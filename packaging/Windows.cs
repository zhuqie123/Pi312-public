using System;
using System.Diagnostics;
using System.IO;
using System.Threading;
using System.Windows.Forms;
using System.Drawing;
using System.Net;

class YanPi {
    static string origin;
    static Process service;
    static NotifyIcon tray;
    static bool quitting;

    static void Open() {
        Process.Start(new ProcessStartInfo(origin) { UseShellExecute = true });
    }

    [STAThread]
    static int Main(string[] args) {
        bool check = args.Length == 1 && args[0] == "--check";
        bool first;
        using (var mutex = new Mutex(true, @"Local\YanPiStudy", out first)) {
            if (!first) {
                using (var open = EventWaitHandle.OpenExisting(@"Local\YanPiOpen")) open.Set();
                return 0;
            }
            using (var open = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\YanPiOpen")) {
                try {
                    var root = AppDomain.CurrentDomain.BaseDirectory;
                    var start = new ProcessStartInfo(Path.Combine(root, "node.exe"), "server.mjs") {
                        WorkingDirectory = Path.Combine(root, "core"),
                        UseShellExecute = false, CreateNoWindow = true,
                        RedirectStandardOutput = true, RedirectStandardInput = true
                    };
                    var env = start.EnvironmentVariables;
                    env["NO_OPEN"]="1";
                    env["PORT"]="0";
                    env["PI312_HOME"]=check ? Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString())
                        : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Pi312");
                    env["YANPI_LAUNCHER"]="1";
                    service = Process.Start(start);
                    var line = service.StandardOutput.ReadLineAsync();
                    if (!line.Wait(45000) || !System.Text.RegularExpressions.Regex.IsMatch(line.Result ?? "", @"^http://127\.0\.0\.1:\d+$"))
                        throw new Exception("服务无法启动，请检查安装是否完整。");
                    origin = line.Result;
                    service.StandardOutput.ReadToEndAsync();
                    if (check) {
                        using (var client = new WebClient()) {
                            client.Proxy = null;
                            return client.DownloadString(origin).Contains("interview.js") ? 0 : 2;
                        }
                    }
                    Application.EnableVisualStyles();
                    var menu = new ContextMenuStrip();
                    menu.Items.Add("打开研pi", null, (s,e)=>Open());
                    menu.Items.Add("退出研pi", null, (s,e)=>Application.Exit());
                    tray = new NotifyIcon { Text = "研pi · 学习助手", Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath),
                        Visible = true, ContextMenuStrip = menu };
                    tray.DoubleClick += (s,e)=>Open();
                    var timer = new System.Windows.Forms.Timer {Interval = 500};
                    timer.Tick += (s,e)=>{
                        if (service.HasExited && !quitting) {
                            timer.Stop();
                            MessageBox.Show("本机学习服务已停止，请重新打开研pi。","研pi");
                            Application.Exit();
                        } else if(open.WaitOne(0)) Open();
                    };
                    Open();
                    timer.Start();
                    Application.Run();
                    return 0;
                } catch (Exception ex) {
                    if (!check) MessageBox.Show(ex.Message, "研pi");
                    return 1;
                } finally {
                    quitting=true;
                    if (tray!=null) {tray.Visible=false;tray.Dispose();}
                    if(service!=null && !service.HasExited){
                        service.StandardInput.Close();
                        if(!service.WaitForExit(4000))service.Kill();
                    }
                }
            }
        }
    }
}
