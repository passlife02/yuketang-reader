using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("雨课堂资料下载器")]
[assembly: System.Reflection.AssemblyDescription("yuketang-reader 的 Windows 一键启动器")]
[assembly: System.Reflection.AssemblyProduct("yuketang-reader")]
[assembly: System.Reflection.AssemblyCompany("yuketang-reader")]
[assembly: System.Reflection.AssemblyVersion("0.3.0.0")]
[assembly: System.Reflection.AssemblyFileVersion("0.3.0.0")]
[assembly: System.Reflection.AssemblyInformationalVersion("0.3.0")]

namespace YuketangReaderLauncher
{
    internal static class Program
    {
        public const string AppName = "雨课堂资料下载器";
        public const string AppVersion = "0.3.0";
        public const string RepoUrl = "https://github.com/passlife02/yuketang-reader";

        [STAThread]
        private static int Main(string[] args)
        {
            if (args != null && args.Length > 0)
            {
                if (args[0] == "--version")
                {
                    try { Console.OutputEncoding = Encoding.UTF8; } catch { }
                    Console.WriteLine(AppName + " " + AppVersion);
                    return 0;
                }
                if (args[0] == "--diagnose")
                {
                    return Diagnostics.Run(args);
                }
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainForm());
            return 0;
        }
    }

    internal sealed class Theme
    {
        public static readonly Color Canvas = Color.FromArgb(245, 247, 251);
        public static readonly Color Card = Color.White;
        public static readonly Color Ink = Color.FromArgb(15, 23, 42);
        public static readonly Color Body = Color.FromArgb(51, 65, 85);
        public static readonly Color Muted = Color.FromArgb(100, 116, 139);
        public static readonly Color Line = Color.FromArgb(226, 232, 240);
        public static readonly Color Accent = Color.FromArgb(37, 99, 235);
        public static readonly Color AccentDark = Color.FromArgb(29, 78, 216);
        public static readonly Color AccentDeep = Color.FromArgb(30, 64, 175);
        public static readonly Color AccentSoft = Color.FromArgb(239, 246, 255);
        public static readonly Color Success = Color.FromArgb(21, 128, 61);
        public static readonly Color Danger = Color.FromArgb(185, 28, 28);
        public static readonly Color Warning = Color.FromArgb(180, 83, 9);
        public static readonly Color LogBg = Color.FromArgb(15, 23, 42);
        public static readonly Color LogText = Color.FromArgb(203, 213, 225);
        public static readonly Color LogError = Color.FromArgb(252, 165, 165);
    }

    internal sealed class CourseInfo
    {
        public string Title { get; set; }
        public string Teacher { get; set; }
        public string ClassName { get; set; }
        public string ClassroomId { get; set; }
        public long Term { get; set; }
        public int Role { get; set; }
    }

    internal sealed class ProcessResult
    {
        public int ExitCode;
        public string StdOut;
        public string StdErr;
        public string Combined
        {
            get { return (StdOut ?? string.Empty) + "\n" + (StdErr ?? string.Empty); }
        }
    }

    internal static class NodeLocator
    {
        public static string Find(out string version, out int major)
        {
            version = null;
            major = 0;
            List<string> candidates = new List<string>();
            string env = Environment.GetEnvironmentVariable("YUKETANG_NODE");
            if (!string.IsNullOrWhiteSpace(env)) candidates.Add(env.Trim());
            candidates.Add("node");
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo("where.exe", "node");
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.RedirectStandardOutput = true;
                psi.RedirectStandardError = true;
                using (Process p = Process.Start(psi))
                {
                    string output = p.StandardOutput.ReadToEnd();
                    if (p.WaitForExit(3000))
                    {
                        foreach (string line in output.Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
                        {
                            string item = line.Trim();
                            if (item.Length > 0) candidates.Add(item);
                        }
                    }
                }
            }
            catch { }

            string exeDir = AppDomain.CurrentDomain.BaseDirectory;
            candidates.Add(Path.Combine(exeDir, "node.exe"));
            candidates.Add(Path.Combine(exeDir, "node", "node.exe"));
            candidates.Add(Path.Combine(exeDir, "runtime", "node.exe"));
            string pf = Environment.GetEnvironmentVariable("ProgramFiles");
            string pf86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)");
            string local = Environment.GetEnvironmentVariable("LOCALAPPDATA");
            if (!string.IsNullOrEmpty(pf)) candidates.Add(Path.Combine(pf, "nodejs", "node.exe"));
            if (!string.IsNullOrEmpty(pf86)) candidates.Add(Path.Combine(pf86, "nodejs", "node.exe"));
            if (!string.IsNullOrEmpty(local)) candidates.Add(Path.Combine(local, "Programs", "nodejs", "node.exe"));

            HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (string candidate in candidates)
            {
                if (string.IsNullOrWhiteSpace(candidate) || !seen.Add(candidate)) continue;
                string v = TryVersion(candidate);
                if (v == null) continue;
                Match m = Regex.Match(v, @"(\d+)");
                int maj = m.Success ? int.Parse(m.Groups[1].Value) : 0;
                version = v;
                major = maj;
                return candidate;
            }
            return null;
        }

        private static string TryVersion(string fileName)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(fileName, "-v");
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.RedirectStandardOutput = true;
                psi.RedirectStandardError = true;
                psi.StandardOutputEncoding = Encoding.UTF8;
                using (Process p = Process.Start(psi))
                {
                    string output = p.StandardOutput.ReadToEnd().Trim();
                    string err = p.StandardError.ReadToEnd();
                    if (p.WaitForExit(4000) && p.ExitCode == 0 && output.Length > 0) return output;
                }
            }
            catch { }
            return null;
        }
    }

    internal static class ProcessRunner
    {
        public static string Quote(string value)
        {
            if (value == null) value = string.Empty;
            StringBuilder sb = new StringBuilder();
            sb.Append('"');
            int backslashes = 0;
            foreach (char ch in value)
            {
                if (ch == '\\')
                {
                    backslashes++;
                }
                else if (ch == '"')
                {
                    sb.Append('\\', backslashes * 2 + 1);
                    sb.Append('"');
                    backslashes = 0;
                }
                else
                {
                    if (backslashes > 0) sb.Append('\\', backslashes);
                    sb.Append(ch);
                    backslashes = 0;
                }
            }
            if (backslashes > 0) sb.Append('\\', backslashes * 2);
            sb.Append('"');
            return sb.ToString();
        }

        public static async Task<ProcessResult> RunAsync(
            string fileName, string arguments, string workingDir,
            Action<string, bool> onLine, Action<Process> onStarted)
        {
            ProcessStartInfo psi = new ProcessStartInfo(fileName, arguments);
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.StandardOutputEncoding = Encoding.UTF8;
            psi.StandardErrorEncoding = Encoding.UTF8;
            psi.WorkingDirectory = workingDir;
            psi.EnvironmentVariables["NODE_NO_WARNINGS"] = "1";
            Process proc = new Process();
            proc.StartInfo = psi;
            StringBuilder outBuf = new StringBuilder();
            StringBuilder errBuf = new StringBuilder();
            object gate = new object();
            proc.OutputDataReceived += (s, e) =>
            {
                if (e.Data == null) return;
                lock (gate) { outBuf.AppendLine(e.Data); }
                if (onLine != null) onLine(e.Data, false);
            };
            proc.ErrorDataReceived += (s, e) =>
            {
                if (e.Data == null) return;
                lock (gate) { errBuf.AppendLine(e.Data); }
                if (onLine != null) onLine(e.Data, true);
            };
            proc.Start();
            if (onStarted != null) onStarted(proc);
            proc.BeginOutputReadLine();
            proc.BeginErrorReadLine();
            await Task.Run(() => proc.WaitForExit());
            ProcessResult result = new ProcessResult();
            result.ExitCode = proc.ExitCode;
            lock (gate)
            {
                result.StdOut = outBuf.ToString();
                result.StdErr = errBuf.ToString();
            }
            proc.Dispose();
            return result;
        }
    }

    internal static class Diagnostics
    {
        public static int Run(string[] args)
        {
            StringBuilder sb = new StringBuilder();
            sb.AppendLine(Program.AppName + " " + Program.AppVersion);
            string exeDir = AppDomain.CurrentDomain.BaseDirectory;
            string exe = Path.Combine(exeDir, "yuketang-reader.exe");
            string cli = Path.Combine(exeDir, "cli.mjs");
            sb.AppendLine("base dir: " + exeDir);
            sb.AppendLine("cli.mjs: " + (File.Exists(cli) ? "OK" : "MISSING"));
            sb.AppendLine("lib/yt.mjs: " + (File.Exists(Path.Combine(exeDir, "lib", "yt.mjs")) ? "OK" : "MISSING"));
            string version;
            int major;
            string node = NodeLocator.Find(out version, out major);
            if (node == null)
            {
                sb.AppendLine("node: NOT FOUND");
            }
            else
            {
                sb.AppendLine("node: " + node);
                sb.AppendLine("node version: " + version + " (major " + major + ")");
                sb.AppendLine("node 22+: " + (major >= 22 ? "OK" : "TOO OLD"));
            }
            sb.AppendLine("default output: " + Path.Combine(exeDir, "output"));
            string text = sb.ToString();
            try { Console.OutputEncoding = Encoding.UTF8; } catch { }
            try { Console.Write(text); } catch { }
            if (args.Length > 1)
            {
                try { File.WriteAllText(args[1], text, new UTF8Encoding(false)); } catch { }
            }
            return (node != null && major >= 22 && File.Exists(cli)) ? 0 : 1;
        }
    }

    internal sealed class GradientHeader : Panel
    {
        protected override void OnPaintBackground(PaintEventArgs e)
        {
            using (LinearGradientBrush brush = new LinearGradientBrush(
                this.ClientRectangle,
                Color.FromArgb(30, 64, 175),
                Color.FromArgb(37, 99, 235),
                10f))
            {
                e.Graphics.FillRectangle(brush, this.ClientRectangle);
            }
            using (SolidBrush glow = new SolidBrush(Color.FromArgb(22, 255, 255, 255)))
            {
                e.Graphics.FillEllipse(glow, this.Width - 260, -150, 360, 360);
                e.Graphics.FillEllipse(glow, this.Width - 150, 30, 260, 260);
            }
        }
    }

    internal sealed class MainForm : Form
    {
        private readonly Color _canvas = Theme.Canvas;
        private readonly Font _uiFont = new Font("Microsoft YaHei UI", 9.5f);
        private readonly Font _smallFont = new Font("Microsoft YaHei UI", 8.8f);
        private readonly Font _boldFont = new Font("Microsoft YaHei UI", 10f, FontStyle.Bold);

        private GradientHeader _header;
        private DataGridView _grid;
        private TextBox _outBox;
        private RichTextBox _logBox;
        private Label _statusLabel;
        private Label _accountLabel;
        private Label _countLabel;
        private LinkLabel _lnkAllLatest;
        private LinkLabel _lnkClear;
        private Button _btnLogin;
        private Button _btnRefresh;
        private Button _btnBrowse;
        private Button _btnOpen;
        private Button _btnHtml;
        private Button _btnSync;
        private ProgressBar _bar;

        private bool _busy;
        private bool _nodeChecked;
        private bool _nodeOk;
        private string _nodePath;
        private string _nodeVersion;
        private int _nodeMajor;
        private string _port;
        private string _profileOverride;
        private Process _activeProcess;
        private List<CourseInfo> _courses = new List<CourseInfo>();
        private long _latestTerm;

        public MainForm()
        {
            this.Text = Program.AppName;
            this.ClientSize = new Size(980, 800);
            this.MinimumSize = new Size(850, 700);
            this.StartPosition = FormStartPosition.CenterScreen;
            this.BackColor = _canvas;
            this.Font = _uiFont;
            this.AutoScaleMode = AutoScaleMode.Dpi;
            try { this.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            this.DoubleBuffered = true;
            _port = Environment.GetEnvironmentVariable("YUKETANG_READER_PORT");
            if (string.IsNullOrWhiteSpace(_port)) _port = "9333";
            _profileOverride = Environment.GetEnvironmentVariable("YUKETANG_READER_PROFILE");

            BuildUi();
            this.Shown += async (s, e) => { await InitializeAsync(); };
            this.FormClosing += MainForm_FormClosing;
        }

        private Button MakeButton(string text, int width, int height, Color back, Color fore, Color hover, bool bordered)
        {
            Button b = new Button();
            b.Text = text;
            b.Width = width;
            b.Height = height;
            b.FlatStyle = FlatStyle.Flat;
            b.BackColor = back;
            b.ForeColor = fore;
            b.Font = new Font("Microsoft YaHei UI", 9.3f, FontStyle.Bold);
            b.Cursor = Cursors.Hand;
            b.UseVisualStyleBackColor = false;
            b.TabStop = true;
            b.FlatAppearance.BorderSize = bordered ? 1 : 0;
            if (bordered) b.FlatAppearance.BorderColor = Theme.Line;
            b.FlatAppearance.MouseOverBackColor = hover;
            b.FlatAppearance.MouseDownBackColor = hover;
            b.Margin = new Padding(0, 4, 8, 4);
            return b;
        }

        private void BuildUi()
        {
            TableLayoutPanel root = new TableLayoutPanel();
            root.Dock = DockStyle.Fill;
            root.ColumnCount = 1;
            root.RowCount = 2;
            root.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            root.RowStyles.Add(new RowStyle(SizeType.Absolute, 96f));
            root.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));
            root.BackColor = _canvas;

            // ── Header ─────────────────────────────────────────────
            _header = new GradientHeader();
            _header.Dock = DockStyle.Fill;
            _header.Margin = new Padding(0);

            Label title = new Label();
            title.Text = Program.AppName;
            title.Font = new Font("Microsoft YaHei UI", 20f, FontStyle.Bold);
            title.ForeColor = Color.White;
            title.BackColor = Color.Transparent;
            title.AutoSize = true;
            title.Location = new Point(28, 15);

            Label subtitle = new Label();
            subtitle.Text = "把雨课堂里你听的课程，一键整理成自己的课件、测试和作业";
            subtitle.Font = new Font("Microsoft YaHei UI", 9.5f);
            subtitle.ForeColor = Color.FromArgb(219, 234, 254);
            subtitle.BackColor = Color.Transparent;
            subtitle.AutoSize = true;
            subtitle.Location = new Point(31, 58);

            LinkLabel github = new LinkLabel();
            github.Text = "GitHub 仓库 ↗";
            github.AutoSize = true;
            github.LinkColor = Color.White;
            github.ActiveLinkColor = Color.FromArgb(191, 219, 254);
            github.VisitedLinkColor = Color.White;
            github.LinkBehavior = LinkBehavior.HoverUnderline;
            github.BackColor = Color.Transparent;
            github.Font = new Font("Microsoft YaHei UI", 9f);
            github.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            github.Location = new Point(_header.Width - 140, 31);
            github.LinkClicked += (s, e) =>
            {
                try { Process.Start(new ProcessStartInfo(Program.RepoUrl) { UseShellExecute = true }); }
                catch { }
            };
            _header.Resize += (s, e) => { github.Location = new Point(Math.Max(0, _header.Width - github.Width - 28), 31); };
            _header.Controls.Add(title);
            _header.Controls.Add(subtitle);
            _header.Controls.Add(github);
            root.Controls.Add(_header, 0, 0);

            // ── Body ───────────────────────────────────────────────
            TableLayoutPanel body = new TableLayoutPanel();
            body.Dock = DockStyle.Fill;
            body.Padding = new Padding(24, 14, 24, 14);
            body.ColumnCount = 1;
            body.RowCount = 8;
            body.BackColor = _canvas;
            body.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            body.RowStyles.Add(new RowStyle(SizeType.Absolute, 36f));   // steps line
            body.RowStyles.Add(new RowStyle(SizeType.Absolute, 46f));   // login row
            body.RowStyles.Add(new RowStyle(SizeType.Absolute, 36f));   // courses heading
            body.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));   // course list
            body.RowStyles.Add(new RowStyle(SizeType.Absolute, 44f));   // output row
            body.RowStyles.Add(new RowStyle(SizeType.Absolute, 26f));   // log label
            body.RowStyles.Add(new RowStyle(SizeType.Absolute, 138f));  // log
            body.RowStyles.Add(new RowStyle(SizeType.Absolute, 62f));   // action row
            Label steps = new Label();
            steps.Text = "① 登录雨课堂并扫码      →      ② 勾选要下载的课程      →      ③ 点击「开始下载所选课程」";
            steps.Font = new Font("Microsoft YaHei UI", 9.3f);
            steps.ForeColor = Theme.Body;
            steps.Dock = DockStyle.Fill;
            steps.TextAlign = ContentAlignment.MiddleLeft;
            steps.Margin = new Padding(0);
            body.Controls.Add(steps, 0, 0);

            FlowLayoutPanel loginRow = new FlowLayoutPanel();
            loginRow.Dock = DockStyle.Fill;
            loginRow.FlowDirection = FlowDirection.LeftToRight;
            loginRow.WrapContents = false;
            loginRow.BackColor = _canvas;
            loginRow.Margin = new Padding(0);
            loginRow.Padding = new Padding(0, 4, 0, 0);

            _btnLogin = MakeButton("登录雨课堂", 132, 34, Theme.Accent, Color.White, Theme.AccentDark, false);
            _btnLogin.Click += async (s, e) => { await LoginAsync(); };
            _btnRefresh = MakeButton("刷新课程", 104, 34, Color.White, Theme.Ink, Color.FromArgb(241, 245, 249), true);
            _btnRefresh.Click += async (s, e) => { await RefreshAsync(); };
            _accountLabel = new Label();
            _accountLabel.AutoSize = true;
            _accountLabel.Font = new Font("Microsoft YaHei UI", 9f, FontStyle.Bold);
            _accountLabel.ForeColor = Theme.Muted;
            _accountLabel.Margin = new Padding(4, 13, 8, 0);
            _accountLabel.Text = "正在检查登录状态…";
            Label hint = new Label();
            hint.Text = "首次使用：点「登录雨课堂」，在打开的窗口里用微信或雨课堂 App 扫码";
            hint.AutoSize = true;
            hint.Font = new Font("Microsoft YaHei UI", 8.8f);
            hint.ForeColor = Theme.Muted;
            hint.Margin = new Padding(4, 14, 0, 0);
            loginRow.Controls.Add(_btnLogin);
            loginRow.Controls.Add(_btnRefresh);
            loginRow.Controls.Add(_accountLabel);
            loginRow.Controls.Add(hint);
            body.Controls.Add(loginRow, 0, 1);

            TableLayoutPanel courseHead = new TableLayoutPanel();
            courseHead.Dock = DockStyle.Fill;
            courseHead.ColumnCount = 2;
            courseHead.RowCount = 1;
            courseHead.Margin = new Padding(0, 2, 0, 6);
            courseHead.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            courseHead.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            FlowLayoutPanel leftHead = new FlowLayoutPanel();
            leftHead.AutoSize = true;
            leftHead.FlowDirection = FlowDirection.LeftToRight;
            leftHead.WrapContents = false;
            leftHead.Margin = new Padding(0);
            Label courseTitle = new Label();
            courseTitle.Text = "我的课程";
            courseTitle.Font = new Font("Microsoft YaHei UI", 10.5f, FontStyle.Bold);
            courseTitle.ForeColor = Theme.Ink;
            courseTitle.AutoSize = true;
            courseTitle.Margin = new Padding(0, 6, 8, 0);
            _countLabel = new Label();
            _countLabel.Text = "（已选 0 / 共 0）";
            _countLabel.Font = _smallFont;
            _countLabel.ForeColor = Theme.Muted;
            _countLabel.AutoSize = true;
            _countLabel.Margin = new Padding(0, 8, 0, 0);
            leftHead.Controls.Add(courseTitle);
            leftHead.Controls.Add(_countLabel);
            FlowLayoutPanel rightHead = new FlowLayoutPanel();
            rightHead.AutoSize = true;
            rightHead.FlowDirection = FlowDirection.RightToLeft;
            rightHead.WrapContents = false;
            rightHead.Margin = new Padding(0);
            _lnkClear = new LinkLabel();
            _lnkClear.Text = "清空选择";
            _lnkClear.AutoSize = true;
            _lnkClear.Font = _smallFont;
            _lnkClear.LinkColor = Theme.Muted;
            _lnkClear.ActiveLinkColor = Theme.Body;
            _lnkClear.VisitedLinkColor = Theme.Muted;
            _lnkClear.Margin = new Padding(14, 7, 4, 0);
            _lnkClear.Click += (s, e) => { SetAllChecked(false, false); };
            _lnkAllLatest = new LinkLabel();
            _lnkAllLatest.Text = "全选最新学期";
            _lnkAllLatest.AutoSize = true;
            _lnkAllLatest.Font = _smallFont;
            _lnkAllLatest.LinkColor = Theme.Accent;
            _lnkAllLatest.ActiveLinkColor = Theme.AccentDark;
            _lnkAllLatest.VisitedLinkColor = Theme.Accent;
            _lnkAllLatest.Margin = new Padding(4, 7, 4, 0);
            _lnkAllLatest.Click += (s, e) => { SetAllChecked(true, true); };
            rightHead.Controls.Add(_lnkClear);
            rightHead.Controls.Add(_lnkAllLatest);
            courseHead.Controls.Add(leftHead, 0, 0);
            courseHead.Controls.Add(rightHead, 1, 0);
            body.Controls.Add(courseHead, 0, 2);

            // DataGridView — course list
            _grid = new DataGridView();
            _grid.Dock = DockStyle.Fill;
            _grid.BackgroundColor = Theme.Card;
            _grid.BorderStyle = BorderStyle.None;
            _grid.CellBorderStyle = DataGridViewCellBorderStyle.SingleHorizontal;
            _grid.GridColor = Color.FromArgb(238, 242, 247);
            _grid.RowHeadersVisible = false;
            _grid.AllowUserToAddRows = false;
            _grid.AllowUserToDeleteRows = false;
            _grid.AllowUserToResizeRows = false;
            _grid.AllowUserToOrderColumns = false;
            _grid.AllowUserToResizeColumns = false;
            _grid.MultiSelect = false;
            _grid.SelectionMode = DataGridViewSelectionMode.FullRowSelect;
            _grid.AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill;
            _grid.EnableHeadersVisualStyles = false;
            _grid.ColumnHeadersHeightSizeMode = DataGridViewColumnHeadersHeightSizeMode.DisableResizing;
            _grid.ColumnHeadersHeight = 40;
            _grid.ColumnHeadersBorderStyle = DataGridViewHeaderBorderStyle.None;
            _grid.ColumnHeadersDefaultCellStyle.BackColor = Color.FromArgb(248, 250, 252);
            _grid.ColumnHeadersDefaultCellStyle.ForeColor = Color.FromArgb(71, 85, 105);
            _grid.ColumnHeadersDefaultCellStyle.Font = new Font("Microsoft YaHei UI", 9f, FontStyle.Bold);
            _grid.ColumnHeadersDefaultCellStyle.SelectionBackColor = Color.FromArgb(248, 250, 252);
            _grid.ColumnHeadersDefaultCellStyle.SelectionForeColor = Color.FromArgb(71, 85, 105);
            _grid.ColumnHeadersDefaultCellStyle.Padding = new Padding(6, 0, 0, 0);
            _grid.DefaultCellStyle.BackColor = Color.White;
            _grid.DefaultCellStyle.ForeColor = Theme.Ink;
            _grid.DefaultCellStyle.Font = new Font("Microsoft YaHei UI", 9.3f);
            _grid.DefaultCellStyle.SelectionBackColor = Theme.AccentSoft;
            _grid.DefaultCellStyle.SelectionForeColor = Theme.Ink;
            _grid.DefaultCellStyle.Padding = new Padding(6, 0, 6, 0);
            _grid.RowTemplate.Height = 38;
            _grid.ShowCellToolTips = true;
            _grid.StandardTab = true;
            _grid.ReadOnly = false;

            DataGridViewCheckBoxColumn colSel = new DataGridViewCheckBoxColumn();
            colSel.HeaderText = "";
            colSel.Name = "sel";
            colSel.Width = 38;
            colSel.FillWeight = 4f;
            colSel.MinimumWidth = 38;
            colSel.ReadOnly = false;
            colSel.Resizable = DataGridViewTriState.False;
            colSel.DefaultCellStyle.Alignment = DataGridViewContentAlignment.MiddleCenter;
            colSel.DefaultCellStyle.Padding = new Padding(0);

            DataGridViewTextBoxColumn colTitle = new DataGridViewTextBoxColumn();
            colTitle.HeaderText = "课程";
            colTitle.Name = "title";
            colTitle.FillWeight = 31f;
            colTitle.MinimumWidth = 170;
            colTitle.ReadOnly = true;
            colTitle.DefaultCellStyle.Font = new Font("Microsoft YaHei UI", 9.4f, FontStyle.Bold);

            DataGridViewTextBoxColumn colTeacher = new DataGridViewTextBoxColumn();
            colTeacher.HeaderText = "教师";
            colTeacher.Name = "teacher";
            colTeacher.FillWeight = 11f;
            colTeacher.MinimumWidth = 66;
            colTeacher.ReadOnly = true;
            colTeacher.DefaultCellStyle.ForeColor = Theme.Body;

            DataGridViewTextBoxColumn colClass = new DataGridViewTextBoxColumn();
            colClass.HeaderText = "班级";
            colClass.Name = "klass";
            colClass.FillWeight = 39f;
            colClass.MinimumWidth = 190;
            colClass.ReadOnly = true;
            colClass.DefaultCellStyle.ForeColor = Theme.Body;

            DataGridViewTextBoxColumn colTerm = new DataGridViewTextBoxColumn();
            colTerm.HeaderText = "学期";
            colTerm.Name = "term";
            colTerm.FillWeight = 11f;
            colTerm.MinimumWidth = 64;
            colTerm.ReadOnly = true;
            colTerm.DefaultCellStyle.ForeColor = Theme.Muted;

            _grid.Columns.AddRange(new DataGridViewColumn[] { colSel, colTitle, colTeacher, colClass, colTerm });
            _grid.CurrentCellDirtyStateChanged += (s, e) =>
            {
                if (_grid.IsCurrentCellDirty) _grid.CommitEdit(DataGridViewDataErrorContexts.Commit);
            };
            _grid.CellValueChanged += (s, e) =>
            {
                if (e.ColumnIndex == 0 && e.RowIndex >= 0) UpdateSelectionCount();
            };
            _grid.CellDoubleClick += (s, e) =>
            {
                if (e.RowIndex >= 0 && e.ColumnIndex > 0)
                {
                    object v = _grid.Rows[e.RowIndex].Cells[0].Value;
                    _grid.Rows[e.RowIndex].Cells[0].Value = !(v is bool && (bool)v);
                    UpdateSelectionCount();
                }
            };
            body.Controls.Add(_grid, 0, 3);

            // Output directory row
            TableLayoutPanel outRow = new TableLayoutPanel();
            outRow.Dock = DockStyle.Fill;
            outRow.ColumnCount = 5;
            outRow.RowCount = 1;
            outRow.Margin = new Padding(0, 8, 0, 2);
            outRow.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            outRow.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            outRow.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            outRow.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            outRow.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            Label outLabel = new Label();
            outLabel.Text = "保存到";
            outLabel.AutoSize = true;
            outLabel.Font = new Font("Microsoft YaHei UI", 9f, FontStyle.Bold);
            outLabel.ForeColor = Theme.Body;
            outLabel.Margin = new Padding(0, 9, 8, 0);
            _outBox = new TextBox();
            _outBox.Dock = DockStyle.Fill;
            _outBox.Font = new Font("Microsoft YaHei UI", 9.2f);
            _outBox.ForeColor = Theme.Ink;
            _outBox.BackColor = Color.White;
            _outBox.BorderStyle = BorderStyle.FixedSingle;
            _outBox.Margin = new Padding(0, 5, 6, 4);
            string envOut = Environment.GetEnvironmentVariable("YUKETANG_READER_OUT");
            _outBox.Text = !string.IsNullOrWhiteSpace(envOut) ? envOut : Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "output");
            _btnBrowse = MakeButton("更改…", 70, 30, Color.White, Theme.Ink, Color.FromArgb(241, 245, 249), true);
            _btnBrowse.Font = new Font("Microsoft YaHei UI", 9f);
            _btnBrowse.Margin = new Padding(0, 4, 6, 2);
            _btnBrowse.Click += (s, e) =>
            {
                using (FolderBrowserDialog dlg = new FolderBrowserDialog())
                {
                    dlg.Description = "选择资料保存位置";
                    dlg.ShowNewFolderButton = true;
                    try { dlg.SelectedPath = GetOutputDir(); } catch { }
                    if (dlg.ShowDialog(this) == DialogResult.OK) _outBox.Text = dlg.SelectedPath;
                }
            };
            _btnHtml = MakeButton("打开资料页", 108, 30, Theme.Accent, Color.White, Theme.AccentDark, false);
            _btnHtml.Font = new Font("Microsoft YaHei UI", 9f, FontStyle.Bold);
            _btnHtml.Margin = new Padding(0, 4, 6, 2);
            _btnHtml.Click += (s, e) => OpenHtmlPage();
            _btnOpen = MakeButton("打开文件夹", 98, 30, Color.White, Theme.Ink, Color.FromArgb(241, 245, 249), true);
            _btnOpen.Font = new Font("Microsoft YaHei UI", 9f);
            _btnOpen.Margin = new Padding(0, 4, 0, 2);
            _btnOpen.Click += (s, e) => OpenOutputFolder(true);
            outRow.Controls.Add(outLabel, 0, 0);
            outRow.Controls.Add(_outBox, 1, 0);
            outRow.Controls.Add(_btnBrowse, 2, 0);
            outRow.Controls.Add(_btnHtml, 3, 0);
            outRow.Controls.Add(_btnOpen, 4, 0);
            body.Controls.Add(outRow, 0, 4);

            Label logLabel = new Label();
            logLabel.Text = "运行日志";
            logLabel.Font = new Font("Microsoft YaHei UI", 8.8f, FontStyle.Bold);
            logLabel.ForeColor = Theme.Muted;
            logLabel.Dock = DockStyle.Fill;
            logLabel.TextAlign = ContentAlignment.BottomLeft;
            logLabel.Margin = new Padding(0, 2, 0, 2);
            body.Controls.Add(logLabel, 0, 5);

            Panel logPanel = new Panel();
            logPanel.Dock = DockStyle.Fill;
            logPanel.BackColor = Theme.LogBg;
            logPanel.Padding = new Padding(12, 8, 6, 8);
            logPanel.Margin = new Padding(0, 2, 0, 8);
            _logBox = new RichTextBox();
            _logBox.Dock = DockStyle.Fill;
            _logBox.BackColor = Theme.LogBg;
            _logBox.ForeColor = Theme.LogText;
            _logBox.BorderStyle = BorderStyle.None;
            _logBox.ReadOnly = true;
            _logBox.DetectUrls = false;
            _logBox.WordWrap = true;
            _logBox.ScrollBars = RichTextBoxScrollBars.Vertical;
            _logBox.Font = new Font("Consolas", 8.6f);
            _logBox.TabStop = false;
            _logBox.Text = "";
            logPanel.Controls.Add(_logBox);
            body.Controls.Add(logPanel, 0, 6);

            // Bottom action row
            TableLayoutPanel actionRow = new TableLayoutPanel();
            actionRow.Dock = DockStyle.Fill;
            actionRow.ColumnCount = 2;
            actionRow.RowCount = 1;
            actionRow.Margin = new Padding(0, 6, 0, 0);
            actionRow.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
            actionRow.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            actionRow.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));
            FlowLayoutPanel statusBox = new FlowLayoutPanel();
            statusBox.Dock = DockStyle.Fill;
            statusBox.FlowDirection = FlowDirection.TopDown;
            statusBox.WrapContents = false;
            statusBox.Margin = new Padding(0, 3, 12, 0);
            statusBox.Padding = new Padding(0);
            _statusLabel = new Label();
            _statusLabel.Text = "正在准备…";
            _statusLabel.Font = new Font("Microsoft YaHei UI", 9.6f, FontStyle.Bold);
            _statusLabel.ForeColor = Theme.Body;
            _statusLabel.AutoSize = true;
            _statusLabel.Margin = new Padding(0, 0, 0, 4);
            _bar = new ProgressBar();
            _bar.Width = 360;
            _bar.Height = 16;
            _bar.Style = ProgressBarStyle.Continuous;
            _bar.Minimum = 0;
            _bar.Maximum = 100;
            _bar.Value = 0;
            _bar.Margin = new Padding(0);
            statusBox.Controls.Add(_statusLabel);
            statusBox.Controls.Add(_bar);
            _btnSync = MakeButton("开始下载所选课程", 228, 46, Theme.Accent, Color.White, Theme.AccentDark, false);
            _btnSync.Font = new Font("Microsoft YaHei UI", 11f, FontStyle.Bold);
            _btnSync.AutoSize = false;
            _btnSync.UseCompatibleTextRendering = false;
            _btnSync.TextAlign = ContentAlignment.MiddleCenter;
            _btnSync.Dock = DockStyle.Fill;
            _btnSync.Margin = new Padding(0, 4, 0, 4);
            _btnSync.Click += async (s, e) => { await SyncAsync(); };
            actionRow.Controls.Add(statusBox, 0, 0);
            actionRow.Controls.Add(_btnSync, 1, 0);
            body.Controls.Add(actionRow, 0, 7);

            root.Controls.Add(body, 0, 1);
            this.Controls.Add(root);
        }

        // ── Node & CLI plumbing ───────────────────────────────────────────────
        private bool EnsureNode(bool showDialog)
        {
            if (_nodeChecked) return _nodeOk;
            _nodeChecked = true;
            string version;
            int major;
            _nodePath = NodeLocator.Find(out version, out major);
            _nodeVersion = version;
            _nodeMajor = major;
            _nodeOk = _nodePath != null && major >= 22 && File.Exists(Path.Combine(AppDir, "cli.mjs"));
            if (_nodeOk) return true;
            _nodeChecked = false;
            if (showDialog)
            {
                string msg;
                if (_nodePath == null)
                    msg = "没有检测到 Node.js。\n\n这个启动器需要 Node.js 22 或更高版本来运行下载核心。\n请先到 https://nodejs.org/zh-cn/download 安装 Node.js（LTS 版本即可），安装完成后重新打开本程序。";
                else if (major < 22)
                    msg = "检测到 Node.js " + version + "，但本程序需要 Node.js 22 或更高版本。\n\n请到 https://nodejs.org/zh-cn/download 安装新版后重试。";
                else
                    msg = "找不到程序核心文件 cli.mjs。\n\n请确认 yuketang-reader.exe 与 cli.mjs、lib 文件夹位于同一个目录（从 GitHub 仓库完整下载或克隆）。";
                MessageBox.Show(this, msg, Program.AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
            return false;
        }

        private string AppDir { get { return AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\'); } }

        private string BuildArgs(string command, string extra)
        {
            StringBuilder sb = new StringBuilder();
            sb.Append("cli.mjs ").Append(command).Append(" --port ").Append(ProcessRunner.Quote(_port));
            if (!string.IsNullOrWhiteSpace(_profileOverride)) sb.Append(" --profile ").Append(ProcessRunner.Quote(_profileOverride));
            if (!string.IsNullOrWhiteSpace(extra)) sb.Append(" ").Append(extra);
            return sb.ToString();
        }

        private async Task<ProcessResult> RunCliAsync(string command, string extra, Action<string, bool> onLine)
        {
            string args = BuildArgs(command, extra);
            ProcessResult r = await ProcessRunner.RunAsync(_nodePath, args, AppDir, onLine, p => { _activeProcess = p; });
            _activeProcess = null;
            return r;
        }

        private string GetOutputDir()
        {
            string dir = _outBox.Text == null ? string.Empty : _outBox.Text.Trim();
            if (dir.Length == 0) dir = Path.Combine(AppDir, "output");
            dir = Environment.ExpandEnvironmentVariables(dir);
            return Path.GetFullPath(dir);
        }

        private void AppendLog(string text, bool error = false)
        {
            if (_logBox.IsDisposed) return;
            if (_logBox.InvokeRequired)
            {
                try { _logBox.BeginInvoke(new Action<string, bool>(AppendLog), text, error); } catch { }
                return;
            }
            Color c = error ? Theme.LogError : Theme.LogText;
            _logBox.SelectionStart = _logBox.TextLength;
            _logBox.SelectionLength = 0;
            _logBox.SelectionColor = c;
            _logBox.AppendText(text + Environment.NewLine);
            _logBox.SelectionStart = _logBox.TextLength;
            _logBox.ScrollToCaret();
        }

        private void OnCliLine(string line, bool isError)
        {
            if (line == null) return;
            string clean = line.TrimEnd();
            if (clean.Trim().Length == 0) return;
            AppendLog(clean, isError);
        }

        private void SetStatus(string text, Color color)
        {
            if (_statusLabel.IsDisposed) return;
            if (_statusLabel.InvokeRequired)
            {
                try { _statusLabel.BeginInvoke(new Action<string, Color>(SetStatus), text, color); } catch { }
                return;
            }
            _statusLabel.Text = text;
            _statusLabel.ForeColor = color;
        }

        private void SetBusy(bool busy, string statusText)
        {
            _busy = busy;
            _btnLogin.Enabled = !busy;
            _btnRefresh.Enabled = !busy;
            _btnSync.Enabled = !busy;
            _btnBrowse.Enabled = !busy;
            _lnkClear.Enabled = !busy;
            _lnkAllLatest.Enabled = !busy;
            _grid.Enabled = !busy;
            this.UseWaitCursor = busy;
            if (busy)
            {
                _bar.Style = ProgressBarStyle.Marquee;
                _bar.MarqueeAnimationSpeed = 28;
                if (statusText != null) SetStatus(statusText, Theme.Accent);
                UpdateSelectionCount();
            }
            else
            {
                _bar.Style = ProgressBarStyle.Continuous;
                _bar.Value = 0;
            }
        }

        private static string TermLabel(long term)
        {
            string s = term.ToString();
            if (s.Length == 6)
            {
                int y;
                int n;
                if (int.TryParse(s.Substring(0, 4), out y) && int.TryParse(s.Substring(4, 2), out n))
                {
                    if (n == 1) return y + "秋";
                    if (n == 2) return (y + 1) + "春";
                    if (n == 3) return (y + 1) + "夏";
                }
            }
            return s;
        }

        // ── Courses ───────────────────────────────────────────────────────────
        private async Task InitializeAsync()
        {
            bool ok = EnsureNode(false);
            if (!ok)
            {
                _accountLabel.Text = "未检测到 Node.js";
                _accountLabel.ForeColor = Theme.Danger;
                SetStatus("需要 Node.js 22+ 才能运行", Theme.Danger);
                AppendLog("未检测到可用的 Node.js 22+。", true);
                AppendLog("请到 https://nodejs.org/zh-cn/download 安装 LTS 版本后重新打开本程序。", false);
                SetBusy(false, null);
                return;
            }
            AppendLog("Node.js " + _nodeVersion + "  ·  " + _nodePath);
            AppendLog("保存目录：" + _outBox.Text);
            SetBusy(true, "正在检查登录状态并读取课程列表…");
            await FetchCoursesCoreAsync();
            SetBusy(false, null);
        }

        private async Task RefreshAsync()
        {
            if (_busy || !EnsureNode(true)) return;
            SetBusy(true, "正在刷新课程列表…");
            await FetchCoursesCoreAsync();
            SetBusy(false, null);
        }

        private async Task<bool> FetchCoursesCoreAsync()
        {
            string outDir;
            try
            {
                outDir = GetOutputDir();
                Directory.CreateDirectory(outDir);
            }
            catch (Exception ex)
            {
                SetAccount("保存路径无效", Theme.Danger);
                SetStatus("保存路径无效，请重新选择文件夹", Theme.Danger);
                AppendLog("保存路径无效：" + ex.Message, true);
                return false;
            }
            AppendLog(">>> 读取课程列表");
            ProcessResult r = await RunCliAsync("courses", "--out " + ProcessRunner.Quote(outDir), OnCliLine);
            if (r.ExitCode != 0)
            {
                string all = r.Combined;
                if (all.Contains("未登录"))
                {
                    SetAccount("尚未登录", Theme.Warning);
                    SetStatus("尚未登录 · 点「登录雨课堂」扫码，成功后会自动加载课程", Theme.Warning);
                    AppendLog("尚未登录雨课堂，请点击「登录雨课堂」。", true);
                }
                else
                {
                    SetAccount("读取课程失败", Theme.Danger);
                    SetStatus("读取课程列表失败，详情见运行日志", Theme.Danger);
                }
                return false;
            }
            string coursesFile = Path.Combine(outDir, "courses.json");
            try
            {
                string json = File.ReadAllText(coursesFile, Encoding.UTF8);
                List<CourseInfo> parsed = ParseCourses(json);
                PopulateGrid(parsed);
                SetAccount("已登录 · 课程 " + _courses.Count + " 门", Theme.Success);
                SetStatus("请勾选要下载的课程，然后点击「开始下载所选课程」", Theme.Body);
                AppendLog("已读取 " + _courses.Count + " 门课程（已自动勾选最新学期 " + TermLabel(_latestTerm) + "）");
                return true;
            }
            catch (Exception ex)
            {
                SetAccount("读取课程失败", Theme.Danger);
                SetStatus("解析课程列表失败，详情见运行日志", Theme.Danger);
                AppendLog("解析 courses.json 失败：" + ex.Message, true);
                return false;
            }
        }

        private void SetAccount(string text, Color color)
        {
            _accountLabel.Text = text;
            _accountLabel.ForeColor = color;
        }

        private static string DictString(Dictionary<string, object> d, string key)
        {
            object v;
            if (!d.TryGetValue(key, out v) || v == null) return string.Empty;
            return Convert.ToString(v);
        }

        private static long DictLong(Dictionary<string, object> d, string key)
        {
            object v;
            if (!d.TryGetValue(key, out v) || v == null) return 0;
            try { return Convert.ToInt64(v); } catch { return 0; }
        }

        private static List<CourseInfo> ParseCourses(string json)
        {
            JavaScriptSerializer ser = new JavaScriptSerializer();
            ser.MaxJsonLength = 16 * 1024 * 1024;
            Dictionary<string, object>[] raw = ser.Deserialize<Dictionary<string, object>[]>(json);
            List<CourseInfo> list = new List<CourseInfo>();
            if (raw != null)
            {
                foreach (Dictionary<string, object> d in raw)
                {
                    CourseInfo c = new CourseInfo();
                    c.Title = DictString(d, "title");
                    c.Teacher = DictString(d, "teacher");
                    c.ClassName = DictString(d, "className");
                    c.ClassroomId = DictString(d, "classroomId");
                    c.Term = DictLong(d, "term");
                    c.Role = (int)DictLong(d, "role");
                    if (c.ClassroomId.Length > 0) list.Add(c);
                }
            }
            return list;
        }

        private void PopulateGrid(List<CourseInfo> list)
        {
            HashSet<string> previous = new HashSet<string>();
            foreach (CourseInfo c in GetCheckedCourses()) previous.Add(c.ClassroomId);
            _courses = list;
            _courses.Sort(delegate(CourseInfo a, CourseInfo b)
            {
                int t = b.Term.CompareTo(a.Term);
                if (t != 0) return t;
                return string.Compare(a.Title, b.Title, StringComparison.CurrentCulture);
            });
            _latestTerm = 0;
            foreach (CourseInfo c in _courses) if (c.Term > _latestTerm) _latestTerm = c.Term;
            bool preserve = false;
            if (previous.Count > 0)
            {
                foreach (CourseInfo c in _courses) if (previous.Contains(c.ClassroomId)) { preserve = true; break; }
            }
            _grid.Rows.Clear();
            foreach (CourseInfo c in _courses)
            {
                bool check = preserve ? previous.Contains(c.ClassroomId) : (c.Term == _latestTerm);
                int idx = _grid.Rows.Add(false, c.Title, c.Teacher, c.ClassName, TermLabel(c.Term));
                DataGridViewRow row = _grid.Rows[idx];
                row.Tag = c;
                row.Cells[0].Value = check;
                row.Cells[0].ToolTipText = "勾选后点击「开始下载所选课程」";
            }
            _grid.ClearSelection();
            _lnkAllLatest.Text = _latestTerm > 0 ? "全选 " + TermLabel(_latestTerm) : "全选最新学期";
            UpdateSelectionCount();
        }

        private List<CourseInfo> GetCheckedCourses()
        {
            List<CourseInfo> list = new List<CourseInfo>();
            if (_grid == null) return list;
            foreach (DataGridViewRow row in _grid.Rows)
            {
                object v = row.Cells[0].Value;
                if (v is bool && (bool)v)
                {
                    CourseInfo c = row.Tag as CourseInfo;
                    if (c != null) list.Add(c);
                }
            }
            return list;
        }

        private void UpdateSelectionCount()
        {
            if (_grid == null || _countLabel == null) return;
            int selected = 0;
            foreach (DataGridViewRow row in _grid.Rows)
            {
                object v = row.Cells[0].Value;
                if (v is bool && (bool)v) selected++;
            }
            string text = "（已选 " + selected + " / 共 " + _grid.Rows.Count + "）";
            if (_countLabel.Text != text) _countLabel.Text = text;
            if (_btnSync != null) _btnSync.Text = selected > 0 ? "开始下载所选课程（" + selected + "）" : "开始下载所选课程";
        }

        private void SetAllChecked(bool value, bool latestOnly)
        {
            if (_busy) return;
            foreach (DataGridViewRow row in _grid.Rows)
            {
                CourseInfo c = row.Tag as CourseInfo;
                bool check = value && (!latestOnly || (c != null && c.Term == _latestTerm));
                row.Cells[0].Value = check;
            }
            UpdateSelectionCount();
        }

        // ── Actions ───────────────────────────────────────────────────────────
        private async Task LoginAsync()
        {
            if (_busy || !EnsureNode(true)) return;
            try { Directory.CreateDirectory(GetOutputDir()); } catch { }
            SetBusy(true, "正在打开雨课堂登录窗口，请扫码…");
            AppendLog(">>> 打开雨课堂登录页。请在弹出的浏览器窗口中扫码登录（最长等待 5 分钟）");
            ProcessResult r = await RunCliAsync("login", "", OnCliLine);
            if (r.ExitCode != 0)
            {
                SetStatus("登录未完成，详情见运行日志", Theme.Danger);
                SetBusy(false, null);
                string detail = (r.StdErr ?? string.Empty).Trim();
                if (detail.Length == 0) detail = (r.StdOut ?? string.Empty).Trim();
                if (detail.Length > 0)
                {
                    string[] detailLines = detail.Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                    if (detailLines.Length > 0) detail = detailLines[detailLines.Length - 1].Trim();
                }
                if (detail.Length == 0) detail = "请查看下方运行日志。";
                MessageBox.Show(this,
                    "登录没有完成：\n\n" + detail + "\n\n请重新点击「登录雨课堂」。正常会自动弹出雨课堂扫码窗口；如果仍然失败，请把上方提示和下方运行日志发给开发者。",
                    Program.AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            // The visible login browser is no longer needed; close it, then read courses headlessly.
            await StopBrowserAsync(false);
            AppendLog("登录成功，正在读取课程列表…");
            SetStatus("登录成功，正在读取课程列表…", Theme.Accent);
            await FetchCoursesCoreAsync();
            SetBusy(false, null);
        }

        private async Task SyncAsync()
        {
            if (_busy || !EnsureNode(true)) return;
            List<CourseInfo> selected = GetCheckedCourses();
            if (selected.Count == 0)
            {
                MessageBox.Show(this, "请先在课程列表里勾选至少一门要下载的课程。", Program.AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            string outDir;
            try
            {
                outDir = GetOutputDir();
                Directory.CreateDirectory(outDir);
            }
            catch (Exception ex)
            {
                MessageBox.Show(this, "保存路径无效：" + ex.Message, Program.AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            SetBusy(true, "正在下载 " + selected.Count + " 门课程，请稍候…");
            StringBuilder extra = new StringBuilder();
            extra.Append("--out ").Append(ProcessRunner.Quote(outDir));
            foreach (CourseInfo c in selected) extra.Append(" --course ").Append(ProcessRunner.Quote(c.ClassroomId));
            List<string> titles = new List<string>();
            foreach (CourseInfo c in selected) titles.Add(c.Title);
            AppendLog(">>> 开始下载 " + selected.Count + " 门课程：" + string.Join("、", titles.ToArray()));
            ProcessResult r = await RunCliAsync("sync", extra.ToString(), OnCliLine);
            int failed = 0;
            bool reportOk = false;
            if (r.ExitCode == 0)
            {
                try
                {
                    string report = Path.Combine(outDir, "sync-report.json");
                    if (File.Exists(report))
                    {
                        JavaScriptSerializer ser = new JavaScriptSerializer();
                        ser.MaxJsonLength = 32 * 1024 * 1024;
                        Dictionary<string, object> d = ser.DeserializeObject(File.ReadAllText(report, Encoding.UTF8)) as Dictionary<string, object>;
                        if (d != null && d.ContainsKey("failures") && d["failures"] is object[])
                        {
                            failed = ((object[])d["failures"]).Length;
                            reportOk = true;
                        }
                    }
                }
                catch { }
            }
            await StopBrowserAsync(false);
            SetBusy(false, null);
            if (r.ExitCode == 0)
            {
                if (failed > 0)
                {
                    SetStatus("下载完成，但有 " + failed + " 项未成功（详见日志和 sync-report.json）", Theme.Warning);
                    AppendLog("同步完成，但 failures 中有 " + failed + " 项。", true);
                }
                else
                {
                    SetStatus("全部下载完成 · 文件在 " + outDir, Theme.Success);
                    _bar.Style = ProgressBarStyle.Continuous;
                    _bar.Value = 100;
                }
                bool hasHtml = File.Exists(Path.Combine(outDir, "index.html"));
                string msg = "下载完成！\n\n保存位置：" + outDir + "\n课程：" + selected.Count + " 门" +
                    (failed > 0 ? "\n其中有 " + failed + " 项失败，详情见运行日志。" : "") +
                    (reportOk ? "" : "\n\n提示：详见运行日志。") +
                    (hasHtml
                        ? "\n\nHTML 资料页已经生成，课件、课后测和试卷都整理在一起，离线也能看。\n\n是否立即打开资料页查看？"
                        : "\n\nHTML 资料页这次没有生成成功（详见运行日志，也可以稍后运行 node cli.mjs html 重试）。\n\n是否立即打开保存文件夹？");
                DialogResult dr = MessageBox.Show(this, msg, Program.AppName, MessageBoxButtons.YesNo, MessageBoxIcon.Information);
                if (dr == DialogResult.Yes)
                {
                    if (hasHtml) OpenHtmlPage();
                    else OpenOutputFolder(false);
                }
            }
            else
            {
                SetStatus("下载失败，详情见运行日志", Theme.Danger);
                MessageBox.Show(this,
                    "下载没有完成。\n\n请查看下方的运行日志。如果提示未登录或登录过期，请点「登录雨课堂」重新扫码；如果需要登录后的浏览器窗口，点登录时会自动处理。",
                    Program.AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private async Task StopBrowserAsync(bool logResult)
        {
            try
            {
                ProcessResult r = await RunCliAsync("stop", "", logResult ? (Action<string, bool>)OnCliLine : ((l, e) => { }));
                if (logResult) AppendLog("已关闭调试浏览器。");
            }
            catch { }
        }

        private void OpenOutputFolder(bool createIfMissing)
        {
            try
            {
                string dir = GetOutputDir();
                if (createIfMissing) Directory.CreateDirectory(dir);
                if (!Directory.Exists(dir))
                {
                    MessageBox.Show(this, "这个文件夹还不存在：\n" + dir, Program.AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }
                Process.Start("explorer.exe", ProcessRunner.Quote(dir));
            }
            catch (Exception ex)
            {
                MessageBox.Show(this, "无法打开文件夹：" + ex.Message, Program.AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private void OpenHtmlPage()
        {
            try
            {
                string indexPath = Path.Combine(GetOutputDir(), "index.html");
                if (!File.Exists(indexPath))
                {
                    MessageBox.Show(this,
                        "还没有可以打开的资料页。\n\n请先勾选课程并点击「开始下载所选课程」；下载完成后会自动在这里生成 index.html。\n\n也可以点「打开文件夹」查看已下载的原始资料。",
                        Program.AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }
                Process.Start(new ProcessStartInfo(indexPath) { UseShellExecute = true });
            }
            catch (Exception ex)
            {
                MessageBox.Show(this, "无法打开资料页：" + ex.Message, Program.AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private void MainForm_FormClosing(object sender, FormClosingEventArgs e)
        {
            if (_busy)
            {
                DialogResult dr = MessageBox.Show(this, "当前任务还在进行中，确定要退出吗？\n退出会中断正在进行的操作。", Program.AppName, MessageBoxButtons.YesNo, MessageBoxIcon.Question);
                if (dr == DialogResult.No)
                {
                    e.Cancel = true;
                    return;
                }
                try { if (_activeProcess != null && !_activeProcess.HasExited) _activeProcess.Kill(); } catch { }
            }
            if (!_nodeOk) return;
            try
            {
                // Close the debugging browser without blocking the UI thread for long.
                ProcessStartInfo psi = new ProcessStartInfo(_nodePath, BuildArgs("stop", ""));
                psi.WorkingDirectory = AppDir;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                Process p = Process.Start(psi);
                p.WaitForExit(2500);
            }
            catch { }
        }
    }
}
