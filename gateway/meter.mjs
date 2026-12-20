import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export class Fault extends Error {
  constructor(status, message) { super(message); this.status = status }
}
export const dayOf = time => new Date(time + 8 * 3600000).toISOString().slice(0, 10)
const digest = token => createHash('sha256').update(token).digest('hex')
const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,48}$/.test(id)
const unauthorized = () => new Fault(401, '接入码无效或已停用。')
export function integer(value, label, max=100000000) {
  const number = Number(value)
  if (!Number.isSafeInteger(number) || number < 1 || number > max) throw Error(label + ' 超出允许范围')
  return number
}

// All money columns are integer micro-yuan. Prices are yuan per million tokens.
function cost(rates, input, output) {
  return Math.ceil(input * rates.input + output * rates.output)
}

function createTables(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS plans (
      code TEXT PRIMARY KEY, title TEXT UNIQUE NOT NULL, tokens INTEGER NOT NULL
    );
    INSERT OR IGNORE INTO plans VALUES('basic','基础版',30000),('pro','进阶版',100000),('max','强化版',300000);
    CREATE TABLE IF NOT EXISTS assignments (
      student TEXT PRIMARY KEY REFERENCES students(id), plan TEXT NOT NULL REFERENCES plans(code), until_day TEXT
    );
    CREATE TRIGGER IF NOT EXISTS use_custom_limit AFTER UPDATE OF daily_tokens ON students
      BEGIN DELETE FROM assignments WHERE student=NEW.id; END;
    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY, student TEXT NOT NULL REFERENCES students(id), category TEXT NOT NULL,
      body TEXT NOT NULL, state TEXT NOT NULL, reply TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS by_student ON feedback(student,created);
    CREATE INDEX IF NOT EXISTS by_status ON feedback(state,updated);
    CREATE TABLE IF NOT EXISTS changes (
      id INTEGER PRIMARY KEY, created INTEGER NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL, active INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS active_notice ON announcements(active) WHERE active=1;
  `)
}

export function entitlement(db,student,day) {
  const row=db.prepare(`SELECT coalesce(p.tokens,s.daily_tokens) AS daily_tokens,p.title AS plan,
    a.until_day AS expires, a.plan AS assigned, s.daily_tokens AS fallback
    FROM students s LEFT JOIN assignments a ON s.id=a.student
    LEFT JOIN plans p ON a.plan=p.code AND (a.until_day IS NULL OR a.until_day>=?)
    WHERE s.id=? AND s.token_hash=? AND s.enabled=1`).get(day,student.id,student.token_hash)
  if(!row)throw new Fault(401,'接入码无效或已停用。')
  return row
}

export class Meter {
  constructor(filename, clock=Date.now) {
    if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive:true, mode:0o700 })
    this.clock = clock
    this.db = new DatabaseSync(filename)
    this.db.exec(`
      PRAGMA busy_timeout=5000;
      PRAGMA journal_mode=WAL;
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS students(
        id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL,
        daily_tokens INTEGER NOT NULL, enabled INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE IF NOT EXISTS calls(
        id TEXT PRIMARY KEY, student TEXT NOT NULL REFERENCES students(id),
        day TEXT NOT NULL, started INTEGER NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('pending','measured','estimated','failed')),
        input INTEGER NOT NULL, output INTEGER NOT NULL, micro INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS per_student ON calls(student,day);
      CREATE INDEX IF NOT EXISTS per_day ON calls(day);
      CREATE INDEX IF NOT EXISTS per_minute ON calls(started);
      CREATE INDEX IF NOT EXISTS pending ON calls(started) WHERE state='pending';
    `)
    createTables(this.db)
  }

  close() { this.db.close() }

  issue(id, dailyTokens, rotate=false) {
    if (!validId(id)) throw Error('请使用 1 至 48 位英文、数字、下划线或短横线作为用户编号')
    const token = 'yp_' + randomBytes(32).toString('base64url')
    if (rotate) {
      const changed = this.db.prepare('UPDATE students SET token_hash=?,enabled=1 WHERE id=?').run(digest(token),id)
      if (!changed.changes) throw Error('用户不存在')
    } else {
      const changed = this.db.prepare('INSERT OR IGNORE INTO students(id,token_hash,daily_tokens) VALUES(?,?,?)')
        .run(id,digest(token),integer(dailyTokens,'每日 Token 配额'))
      if (!changed.changes) throw Error('用户已存在，需要更换接入码请使用 rotate')
    }
    return token
  }

  update(id, dailyTokens) {
    const changed = dailyTokens === null
      ? this.db.prepare('UPDATE students SET enabled=0 WHERE id=?').run(id)
      : this.db.prepare('UPDATE students SET daily_tokens=? WHERE id=?').run(integer(dailyTokens,'每日 Token 配额'),id)
    if (!changed.changes) throw Error('用户不存在')
  }

  authenticate(header) {
    const match = /^Bearer (yp_[\w-]{43})$/i.exec(header || '')
    if (!match) throw unauthorized()
    const row = this.db.prepare('SELECT id,token_hash FROM students WHERE enabled=1 AND token_hash=?').get(digest(match[1]))
    if (!row) throw unauthorized()
    return row
  }

  expire(now) {
    // Upstream requests time out in 50 seconds. Keep abandoned reservations as
    // estimates, including after a restart, until the day rolls over.
    this.db.prepare("UPDATE calls SET state='estimated' WHERE state='pending' AND started<?").run(now-120000)
  }

  usage(student, now=this.clock()) {
    this.expire(now)
    const day = dayOf(now)
    const info = entitlement(this.db,student,day)
    const counts = this.db.prepare(`SELECT
        coalesce(sum(CASE WHEN state='measured' THEN input+output ELSE 0 END),0) AS measured,
        coalesce(sum(CASE WHEN state='estimated' THEN input+output ELSE 0 END),0) AS estimated,
        coalesce(sum(CASE WHEN state='pending' THEN input+output ELSE 0 END),0) AS pending
      FROM calls WHERE student=? AND day=?`).get(student.id,day)
    return { day, limit:info.daily_tokens, ...counts,
      remaining:Math.max(0,info.daily_tokens-counts.measured-counts.estimated-counts.pending) }
  }

  reserve(student, config, input, output) {
    // One transaction for both the student's quota and the shared spending limit.
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const now = this.clock()
      const usage = this.usage(student,now)
      const burst = this.db.prepare(`SELECT count(*) AS attempts FROM calls
        WHERE started>? AND student=?`).get(now-60000,student.id)
      const pending = this.db.prepare(`SELECT count(*) AS total, count(*) FILTER(WHERE student=?) AS mine
        FROM calls WHERE state='pending'`).get(student.id)
      if (burst.attempts >= config.rpm || pending.mine >= 2 || pending.total >= config.parallel)
        throw new Fault(429,'请求太频繁，请稍后再试。')
      if (input+output > usage.remaining)
        throw new Fault(429,'今日剩余额度不足，请缩短材料或明天再试。')
      const micro = cost(config, input, output)
      const {spent} = this.db.prepare('SELECT coalesce(sum(micro),0) AS spent FROM calls WHERE day=?').get(usage.day)
      if (spent + micro > config.budget) throw new Fault(429,'今日服务预算不足，请明天再试。')
      const id = randomUUID()
      this.db.prepare(`INSERT INTO calls(id,student,day,started,provider,model,state,input,output,micro)
        VALUES(?,?,?,?,?,?,'pending',?,?,?)`).run(id,student.id,usage.day,now,config.provider,config.model,input,output,micro)
      this.db.exec('COMMIT')
      return id
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  settle(id, config, usage, rejected=false) {
    if (usage) {
      this.db.prepare(`UPDATE calls SET state='measured',input=?,output=?,micro=?
        WHERE id=? AND state='pending'`)
        .run(usage.input,usage.output,cost(config,usage.input,usage.output),id)
    } else if (rejected) {
      this.db.prepare("UPDATE calls SET state='failed',input=0,output=0,micro=0 WHERE id=? AND state='pending'").run(id)
    } else {
      this.db.prepare("UPDATE calls SET state='estimated' WHERE id=? AND state='pending'").run(id)
    }
  }

  report(day=dayOf(this.clock())) {
    this.expire(this.clock())
    return this.db.prepare(`SELECT s.id,s.enabled,coalesce(p.tokens,s.daily_tokens) AS daily_tokens,c.provider,c.model,c.state,
      count(c.id) AS requests,coalesce(sum(c.input),0) AS input,coalesce(sum(c.output),0) AS output,
      coalesce(sum(c.micro),0)/1000000.0 AS cny
      FROM students s LEFT JOIN assignments a ON a.student=s.id
      LEFT JOIN plans p ON p.code=a.plan AND (a.until_day IS NULL OR a.until_day>=?)
      LEFT JOIN calls c ON c.student=s.id AND c.day=?
      GROUP BY s.id,c.provider,c.model,c.state ORDER BY s.id,c.provider,c.model,c.state`).all(day,day)
  }
}
