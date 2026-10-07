using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using System.Windows.Interop;
using DocumentQA.Services;
using DocumentQA.ViewModels;
using DocumentQA.Views;

internal static class GuiSmoke
{
    private static int count;
    public static async Task RunAsync(string root)
    {
        var settings = new AppSettings();
        var services = new DemoServices(new DemoStore(Path.Combine(root, "gui-data")), settings);
        var desktop = new WindowsDesktopService(settings);
        var vm = new MainViewModel(new TestAuthService(), services, services, services, desktop);
        var preferencesStore = new LayoutPreferencesStore(Path.Combine(root, "gui-preferences.json"));
        var window = new MainWindow(new LayoutPreferences(), preferencesStore) { DataContext = vm };
        Application.Current.MainWindow = window;
        try
        {
            window.Show();
            await Task.Delay(400);
            Assert(window.IsVisible && window.IsLoaded, "Actual Windows window starts");
            var style = GetWindowLong(new WindowInteropHelper(window).Handle, -16);
            Assert((style & 0x00C80000) == 0x00C80000 && (style & 0x00030000) == 0x00030000, "Native caption, system menu, minimize and maximize buttons exist");
            Assert(window.Top >= SystemParameters.WorkArea.Top && window.Left >= SystemParameters.WorkArea.Left, "Caption starts inside visible work area");
            await vm.Auth.SubmitAsync(TestAuthService.TestPassword);
            Assert(vm.SignedIn, "Test account sign-in in actual window");
            var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(200) };
            timer.Tick += (_, _) =>
            {
                var dialog = window.OwnedWindows.OfType<CreateCourseDialog>().FirstOrDefault();
                if (dialog == null) return;
                timer.Stop(); dialog.Model.Name = "Kiểm tra cửa sổ Windows";
                dialog.Model.Description = "Dữ liệu kiểm tra biệt lập.";
                dialog.Model.AcceptCommand.Execute(null);
            };
            timer.Start();
            await vm.CreateCourseCommand.ExecuteAsync();
            timer.Stop();
            Assert(vm.CurrentCourse?.Name == "Kiểm tra cửa sổ Windows", "Native owned create-course dialog");
            var original = Path.Combine(root, "Chon_tep_Windows.txt");
            await File.WriteAllTextAsync(original, "Tệp kiểm thử hộp thoại Windows.");
            var automation = Task.Run(() => ChooseFileAsync(original));
            var selected = desktop.PickDocuments();
            await automation;
            Console.WriteLine($"Windows picker returned {selected.Length} file(s).");
            Assert(selected.Length == 1 && string.Equals(Path.GetFullPath(selected[0]), original, StringComparison.OrdinalIgnoreCase), "Windows OpenFileDialog selects actual file");
            await vm.UploadPathsAsync(selected);
            Assert(vm.Documents.Count == 1 && vm.Documents[0].Status == DocumentQA.Models.DocumentProcessingStatus.Ready, "Selected file copies and completes demo processing");
            window.Width = 1024; window.Height = 720;
            await Task.Delay(300);
            Assert(!vm.SidebarOpen, "Compact window collapses global sidebar");
            SaveWindow(window, Path.Combine(root, "gui-1024x720.png"));
            window.WindowState = WindowState.Maximized; await Task.Delay(150);
            Assert(window.WindowState == WindowState.Maximized, "Standard maximize");
            window.WindowState = WindowState.Minimized; await Task.Delay(150);
            Assert(window.WindowState == WindowState.Minimized, "Standard minimize");
            window.WindowState = WindowState.Normal;
            vm.Question = "Tệp vừa thêm nói gì?";
            await vm.SendCommand.ExecuteAsync();
            Assert(vm.Messages.Last().Sources.Count == 0, "Actual UI keeps uploaded content separate from demo answers");
            var confirmationTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(200) };
            confirmationTimer.Tick += (_, _) =>
            {
                var dialog = window.OwnedWindows.OfType<ConfirmDialog>().FirstOrDefault();
                if (dialog == null) return;
                confirmationTimer.Stop(); dialog.DialogResult = true;
            };
            confirmationTimer.Start();
            await vm.DeleteDocumentCommand.ExecuteAsync(vm.Documents.Single());
            confirmationTimer.Stop();
            Assert(vm.Documents.Count == 0 && File.Exists(original), "Native confirmation deletes metadata and preserves original");
            await vm.HistoryCommand.ExecuteAsync();
            Assert(vm.History.Count >= 3, "History visible in actual window");
            vm.LogoutCommand.Execute(null);
            Assert(!vm.SignedIn, "Logout in actual window");
            vm.DocumentPaneWidth = 324;
            window.Close();
            for (var attempt = 0; attempt < 100 && window.IsVisible; attempt++) await Task.Delay(50);
            Assert(!window.IsVisible, "Standard close");
            Assert((await preferencesStore.LoadAsync()).DocumentPaneWidth == 324, "Actual close saves layout preferences");
            Console.WriteLine($"GUI SMOKE PASS: {count} checks.");
        }
        finally { if (window.IsVisible) window.Close(); }
    }
    private static async Task ChooseFileAsync(string path)
    {
        AutomationElement? dialog = null;
        for (int attempt = 0; attempt < 100; attempt++)
        {
            var handle = FindWindow(null, "Thêm tài liệu vào môn học");
            if (handle != IntPtr.Zero)
            {
                GetWindowThreadProcessId(handle, out var owner);
                if (owner == Environment.ProcessId) dialog = AutomationElement.FromHandle(handle);
            }
            if (dialog != null) break;
            await Task.Delay(100);
        }
        if (dialog == null) throw new Exception("Windows file dialog did not appear or was dismissed before automation could access it.");
        try
        {
            await Task.Delay(400);
            var edits = dialog.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit));
            AutomationElement? filename = null;
            foreach (AutomationElement edit in edits)
            {
                var name = edit.Current.Name;
                if (name.Contains("File name", StringComparison.OrdinalIgnoreCase) || name.Contains("Tên tệp", StringComparison.OrdinalIgnoreCase) || edit.Current.AutomationId == "1148") filename = edit;
            }
            if (filename == null) throw new Exception("Cannot locate the file name field in the Windows dialog.");
            ((ValuePattern)filename.GetCurrentPattern(ValuePattern.Pattern)).SetValue(path);
            filename.SetFocus();
            await Task.Delay(150);
            // Confirm through the file-name edit, including Windows 11 split-button variants.
            var actualValue = ((ValuePattern)filename.GetCurrentPattern(ValuePattern.Pattern)).Current.Value;
            if (actualValue != path || !filename.Current.HasKeyboardFocus) throw new Exception("File name edit did not accept focus/value.");
            KeybdEvent(0x0D, 0, 0, UIntPtr.Zero);
            KeybdEvent(0x0D, 0, 2, UIntPtr.Zero);
        }
        catch
        {
            if (dialog.TryGetCurrentPattern(WindowPattern.Pattern, out var pattern)) ((WindowPattern)pattern).Close();
            throw;
        }
    }
    private static void SaveWindow(Window window, string path)
    {
        var content = (FrameworkElement)window.Content;
        var image = new RenderTargetBitmap((int)content.ActualWidth, (int)content.ActualHeight, 96, 96, PixelFormats.Pbgra32);
        image.Render(content);
        var encoder = new PngBitmapEncoder(); encoder.Frames.Add(BitmapFrame.Create(image));
        using var file = File.Create(path); encoder.Save(file);
    }
    private static void Assert(bool condition, string text)
    {
        if (!condition) throw new Exception("GUI FAIL: " + text);
        count++;
        Console.WriteLine("GUI PASS: " + text);
    }
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr FindWindow(string? className, string windowName);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr handle, out int processId);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] private static extern int GetWindowLong(IntPtr handle, int index);
    [DllImport("user32.dll", EntryPoint = "keybd_event")] private static extern void KeybdEvent(byte virtualKey, byte scan, uint flags, UIntPtr extra);
}
