import assert from 'node:assert/strict'
import {lessonIntent,teachingEvidence,prepareLesson} from './teaching.mjs'

const previous={mode:'question'}
for(const text of ['请讲讲工作记忆','给我讲一下负强化','什么是双重分离','工作记忆和短时记忆的区别'])assert.equal(lessonIntent(text), 'concept')
for(const text of ['这道题为什么选A','我选了 C，为什么不对','请讲解第 8 题','【题目】写出研究假设','A.甲 B.乙 怎么选'])assert.equal(lessonIntent(text),'question')
for(const text of ['帮我出一道题','抽背工作记忆','请帮我批改这道题','模拟阅卷','请帮我安排明天的讲题计划','搜索今年复试要求'])assert.equal(lessonIntent(text),null,text)
assert.equal(lessonIntent('为什么不选A',{hintBody:'未交卷'}),null)
assert.equal(lessonIntent('我当时认为是组间',{},previous),'question')
assert.equal(lessonIntent('这道题先讲概念',{review:{id:1}}),'concept')
assert.equal(lessonIntent('请讲讲负强化',{review:{id:1}}),'concept')
assert.equal(lessonIntent('什么是负强化',{review:{id:1}},previous),'concept')
assert.equal(lessonIntent('因为是两个班',{},null),null)

const topic={name:'工作记忆',k:11,status:'未学',level:'L2',subject:'普通心理学'}
const base={topic,profile:'- **当前备考阶段**：一轮基础\n- **偏好学习方式**：先看案例'}
const first=teachingEvidence(base)
assert.match(first.教学起点,/熟悉情境/)
assert.match(first.本轮任务,/关键词/)
assert.equal(first.画像.偏好,'先看案例')
assert.match(teachingEvidence({...base,topic:{...topic,status:'已通关'}}).教学起点,/换材料/)
assert.match(teachingEvidence({topic,learner:'- **备考阶段**：二轮强化'}).教学起点,/提取框架/)
const weak=teachingEvidence({...base,wrong:[{topicK:11,status:'active',trapNote:'储存和加工'},{topicK:55,status:'active',trapNote:'其他章节'}]})
assert.equal(weak.同考点待复查.length,1)
assert.match(weak.教学起点,/错例/)
const task=attempt=>teachingEvidence({mode:'question',attempt}).本轮任务
assert.match(task({correct:1,conf:1}),/猜对/)
assert.match(task({correct:0,conf:3}),/高信心/)
assert.match(task({correct:1,assisted:true}),/撤掉/)
assert.match(task({correct:null}),/勿判/)
assert.match(task({correct:1}),/不虚构/)
const ctx={live:{desk:{list:[topic,{...topic,k:23,name:'负强化'}]}},kit:{readDoc:()=>''},ui:{canvas:'kb',k:11}}
assert.equal(prepareLesson({...ctx,text:'请讲讲负强化'}).context.k,23)
assert.equal(prepareLesson({...ctx,text:'请讲讲这个考点'}).context.k,11)
assert.equal(prepareLesson({...ctx,text:'给我讲讲感觉阈限'}).context.k,undefined)
console.log('概念、解题、追问、非教学请求分流与分层教学依据通过')
