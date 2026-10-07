using System.Diagnostics;
using System.IO;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using DocumentQA.Models;
using DocumentQA.Services;
using DocumentQA.ViewModels;
using DocumentQA.Views;

internal static class Program
{
    private static int checks;
    private static string root = "";
    private static readonly BindingListener bindings = new();
    [STAThread]
    private static int Main(string[] args)
    {
        Console.OutputEncoding = Encoding.UTF8;
        root = Path.GetFullPath(Path.Combine("artifacts", "tests", DateTime.Now.ToString("yyyyMMdd-HHmmss")));
        Directory.CreateDirectory(root);
        var app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
        app.Resources.MergedDictionaries.Add(new ResourceDictionary { Source = new Uri("/DocumentQA;component/Resources/Theme.xaml", UriKind.Relative) });
        PresentationTraceSources.DataBindingSource.Listeners.Add(bindings);
        PresentationTraceSources.DataBindingSource.Switch.Level = SourceLevels.Error;
        int exit = 0;
        Dispatcher.CurrentDispatcher.BeginInvoke(async () =>
        {
            try
            {
                if (args.Contains("--gui")) { await GuiSmoke.RunAsync(root); Console.WriteLine($"GUI artifacts: {root}"); }
                else { await ServiceTests(); await ViewModelTests(); await RegressionTests.RunAsync(root, Check); Console.WriteLine($"PASS: {checks} automated checks. Artifacts: {root}"); }
            }
            catch (Exception ex) { Console.Error.WriteLine(ex); exit = 1; }
            finally { app.Shutdown(exit); }
        });
        app.Run();
        return exit;
    }
    private static void Check(bool condition, string name)
    {
        if (!condition) throw new Exception("FAIL: " + name);
        checks++; Console.WriteLine("PASS: " + name);
    }
    private static async Task Throws(Func<Task> action, string name)
    {
        try { await action(); } catch (Exception ex) when (ex is InvalidOperationException or IOException or OperationCanceledException) { Check(true, name); return; }
        throw new Exception("FAIL: expected error: " + name);
    }
    private static async Task ServiceTests()
    {
        var storeRoot = Path.Combine(root, "services");
        var store = new DemoStore(storeRoot);
        var service = new DemoServices(store, new AppSettings { MaxUploadMegabytes = 1 });
        var auth = new TestAuthService();
        await Throws(() => auth.SignInAsync("invalid", "wrong"), "Invalid test account rejected");
        Check((await auth.SignInAsync(TestAuthService.TestEmail, TestAuthService.TestPassword)).Email == TestAuthService.TestEmail, "Fixed test account signs in");
        var courses = await service.ListCoursesAsync();
        Check(courses.Count == 3, "Three seeded courses");
        var db = courses.Single(c => c.Name == "Cơ sở dữ liệu");
        var os = courses.Single(c => c.Name == "Hệ điều hành");
        var empty = courses.Single(c => c.Name == "Phân tích dữ liệu");
        Check((await service.ListDocumentsAsync(empty.Id)).Count == 0, "Empty course");
        Check((await service.ListConversationsAsync()).Count == 2, "Two seeded conversations");
        var docs = await service.ListDocumentsAsync(db.Id);
        Check(docs.Any(d => d.Status == DocumentProcessingStatus.Processing), "Seeded processing state");
        Check((await service.ListDocumentsAsync(os.Id)).Any(d => d.Status == DocumentProcessingStatus.Failed), "Seeded failed state");
        Check(new Document { Status = (DocumentProcessingStatus)77 }.StatusText == "Trạng thái chưa xác định", "Unknown status fallback");
        await Throws(() => service.CreateCourseAsync("  ", ""), "Whitespace course rejected");
        var made = await service.CreateCourseAsync("  Môn kiểm thử  ", "Mô tả");
        Check(made.Name == "Môn kiểm thử", "Course name trimmed");
        await Throws(() => service.AskAsync(empty.Id, null, "Hỏi"), "No answer without ready documents");
        var answer = await service.AskAsync(db.Id, null, "Khóa chính là gì?");
        var cite = answer.Messages.Last().Sources.Single();
        var path = await service.ResolveSourceAsync(db.Id, cite.DocumentId);
        Check(path != null && (await File.ReadAllTextAsync(path)).Contains(cite.Excerpt), "Citation matches actual bundled source");
        Check(await service.ResolveSourceAsync(os.Id, cite.DocumentId) == null, "Source cannot cross course boundary");
        await Throws(() => service.AskAsync(os.Id, answer.Id, "Bộ nhớ ảo?"), "Conversation cannot cross course boundary");
        var noMatch = await service.AskAsync(db.Id, null, "Thời tiết ra sao?");
        Check(noMatch.Messages.Last().Sources.Count == 0 && noMatch.Messages.Last().Text.Contains("Chưa tìm"), "Unsupported question has no invented source");
        var original = Path.Combine(root, "original.txt");
        await File.WriteAllTextAsync(original, "Private user content must not become a sample answer.");
        var upload = await service.UploadAsync(made.Id, original);
        Check(upload.Status == DocumentProcessingStatus.Uploaded, "Upload and processing are distinct");
        var second = await service.UploadAsync(made.Id, original);
        Check(upload.StoredName != second.StoredName, "Duplicate names never overwrite");
        var process = service.ProcessAsync(upload.Id);
        Check((await service.ListDocumentsAsync(made.Id)).Single(d => d.Id == upload.Id).Status == DocumentProcessingStatus.Processing, "Processing visible before completion");
        await process;
        Check((await service.ListDocumentsAsync(made.Id)).Single(d => d.Id == upload.Id).Status == DocumentProcessingStatus.Ready, "Processing completes with explicit demo status");
        var userAnswer = await service.AskAsync(made.Id, null, "Khóa chính là gì?");
        Check(userAnswer.Messages.Last().Sources.Count == 0, "Uploaded content is not falsely analyzed");
        var unsupported = Path.Combine(root, "unsupported.exe"); await File.WriteAllTextAsync(unsupported, "test");
        await Throws(() => service.UploadAsync(made.Id, unsupported), "Unsupported extension rejected");
        var large = Path.Combine(root, "large.txt"); await File.WriteAllBytesAsync(large, new byte[1024 * 1024 + 1]);
        await Throws(() => service.UploadAsync(made.Id, large), "Oversized upload rejected");
        var zero = Path.Combine(root, "empty.txt"); await File.WriteAllTextAsync(zero, "");
        await Throws(() => service.UploadAsync(made.Id, zero), "Empty upload rejected");
        await service.DeleteDocumentAsync(upload.Id);
        Check(File.Exists(original) && await File.ReadAllTextAsync(original) == "Private user content must not become a sample answer.", "Deleting document leaves original unchanged");
        await service.DeleteDocumentAsync(cite.DocumentId);
        Check(await service.ResolveSourceAsync(db.Id, cite.DocumentId) == null, "Deleted source no longer opens");
        Check((await service.ListConversationsAsync(db.Id)).Single(c => c.Id == answer.Id).Messages.Last().Sources.Count == 1, "Historical excerpt retained after deletion");
        var reload = new DemoServices(new DemoStore(storeRoot), new());
        Check((await reload.ListCoursesAsync()).Any(c => c.Id == made.Id), "Courses survive store reload");
        Check((await reload.ListConversationsAsync(db.Id)).Any(c => c.Id == answer.Id), "History survives store reload");
        await service.DeleteCourseAsync(made.Id);
        Check(!(await service.ListCoursesAsync()).Any(c => c.Id == made.Id) && (await service.ListConversationsAsync(made.Id)).Count == 0, "Course deletion cascades metadata and history");
        Check(File.Exists(original), "Course deletion preserves source file");
        Check(!(await File.ReadAllTextAsync(Path.Combine(storeRoot, "demo.json"))).Contains(TestAuthService.TestPassword), "Password is never persisted");
        await Throws(() => Task.Run(() => store.SafeFile("../outside.txt")), "Source path traversal rejected");
        var before = (await service.ListCoursesAsync()).Count;
        using (var blocker = new FileStream(Path.Combine(storeRoot, "demo.json.tmp"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None))
            await Throws(() => service.CreateCourseAsync("Not committed", ""), "Write failure surfaces");
        Check((await service.ListCoursesAsync()).Count == before, "Write failure leaves current data unchanged");
        using var cancellation = new CancellationTokenSource(); cancellation.Cancel();
        await Throws(() => service.AskAsync(db.Id, null, "SQL", cancellation.Token), "Question cancellation works");
        var corruptRoot = Path.Combine(root, "corrupt"); Directory.CreateDirectory(corruptRoot);
        await File.WriteAllTextAsync(Path.Combine(corruptRoot, "demo.json"), "broken");
        await Throws(() => new DemoServices(new DemoStore(corruptRoot), new()).ListCoursesAsync(), "Corrupt storage is not silently reset");
        Check(await File.ReadAllTextAsync(Path.Combine(corruptRoot, "demo.json")) == "broken", "Corrupt data remains available for recovery");
    }
    private static async Task ViewModelTests()
    {
        var services = new DemoServices(new DemoStore(Path.Combine(root, "viewmodel")), new());
        var desktop = new FakeDesktop();
        var vm = new MainViewModel(new TestAuthService(), services, services, services, desktop);
        var window = new MainWindow { DataContext = vm };
        var workArea = SystemParameters.WorkArea;
        Check(window.WindowStyle == WindowStyle.SingleBorderWindow && window.ResizeMode == ResizeMode.CanResize, "Native caption and standard window controls enabled");
        Check(window.Left >= workArea.Left && window.Top >= workArea.Top && window.Left + window.Width <= workArea.Right && window.Top + window.Height <= workArea.Bottom, "Startup frame fits available screen including caption");
        await Render(window, "01-login", 1440, 860);
        await vm.Auth.SubmitAsync("wrong");
        Check(!vm.SignedIn && vm.Auth.Error.Length > 0, "Auth form displays validation");
        vm.Auth.Email = TestAuthService.TestEmail;
        await Render(window, "02-login", 1024, 680);
        await vm.Auth.SubmitAsync(TestAuthService.TestPassword);
        Check(vm.SignedIn && vm.Courses.Count == 3, "Test account sign-in loads courses");
        await Render(window, "03-courses", 1440, 860);
        vm.Search = "no such course"; Check(vm.CoursesEmpty, "Course search empty state");
        desktop.NewCourse = ("Môn mới", "Mô tả mới");
        await vm.CreateCourseCommand.ExecuteAsync();
        Check(vm.IsWorkspace && vm.CurrentCourse?.Name == "Môn mới" && vm.Search == "", "Create course clears search and opens workspace");
        Check(!vm.SendCommand.CanExecute(null), "Empty course disables send");
        var created = vm.CurrentCourse!;
        vm.CoursesCommand.Execute(null);
        await vm.DeleteCourseCommand.ExecuteAsync(created);
        Check(!vm.Courses.Any(c => c.Id == created.Id), "Delete course via command");
        var db = vm.Courses.Single(c => c.Name == "Cơ sở dữ liệu");
        var os = vm.Courses.Single(c => c.Name == "Hệ điều hành");
        await vm.OpenCourseCommand.ExecuteAsync(db);
        Check(vm.Documents.All(d => d.CourseId == db.Id), "Workspace only has current course documents");
        vm.Question = "Khóa chính là gì?";
        var send = vm.SendCommand.ExecuteAsync();
        Check(!vm.SendCommand.CanExecute(null), "Duplicate sending disabled");
        await vm.OpenCourseCommand.ExecuteAsync(os);
        await send;
        Check(vm.CurrentCourse?.Id == os.Id && vm.Messages.Count == 0, "Late answer never enters newly selected course");
        await vm.OpenCourseCommand.ExecuteAsync(db);
        vm.Question = "Khóa chính và khóa ngoại khác nhau thế nào?";
        await vm.SendCommand.ExecuteAsync();
        Check(vm.Messages.Count == 2 && vm.Question == "", "Send saves answer and clears successful draft");
        await Render(window, "04-workspace", 1440, 860);
        await vm.SourceCommand.ExecuteAsync(vm.Messages.SelectMany(m => m.Sources).First());
        Check(vm.SourceOpen && vm.OpenSourceCommand.CanExecute(null), "Citation opens matching available source");
        await Render(window, "05-source", 1440, 860);
        vm.SidebarOpen = false;
        await Render(window, "06-compact-source", 1024, 680);
        vm.CloseSourceCommand.Execute(null);
        await Render(window, "07-compact-workspace", 1024, 680, 144);
        for (var i = 0; i < 40; i++) vm.Documents.Add(new Document { CourseId = db.Id, Filename = $"Bai_giang_ten_rat_dai_de_kiem_tra_rut_gon_va_tooltip_{i:00}.pdf", Status = DocumentProcessingStatus.Ready });
        vm.Messages.Add(new ChatMessage { Text = "**Câu trả lời dài để kiểm tra bố cục**\n\n" + string.Join("\n\n", Enumerable.Repeat("- Nội dung minh họa nhiều đoạn, có thể chọn và sao chép. Khi cuộn đọc tin nhắn cũ, giao diện không tự kéo về cuối.", 30)) });
        await Render(window, "09-long-content", 1024, 680);
        Check(FindVisual<TextBox>(window.Content as DependencyObject, b => b.Name == "QuestionInput") is { ActualWidth: > 200 }, "Composer remains usable with long content");
        var sql = vm.Documents.Single(d => d.SampleKey == "sql");
        await vm.DeleteDocumentCommand.ExecuteAsync(sql);
        await vm.SourceCommand.ExecuteAsync(vm.Messages.SelectMany(m => m.Sources).First());
        Check(!vm.OpenSourceCommand.CanExecute(null) && vm.SourceStatus.Contains("đã bị xóa"), "Deleted citation has explicit unavailable state");
        await vm.HistoryCommand.ExecuteAsync();
        Check(vm.History.Count >= 3, "History includes saved questions");
        await Render(window, "08-history", 1440, 860);
        var history = vm.History.First(c => c.CourseId == db.Id);
        await vm.OpenConversationCommand.ExecuteAsync(history);
        Check(vm.Messages.Count == history.Messages.Count && vm.CurrentCourse?.Id == db.Id, "History reopens in correct course");
        vm.NewConversationCommand.Execute(null); Check(vm.Messages.Count == 0, "New conversation clears transcript");
        vm.LogoutCommand.Execute(null); Check(!vm.SignedIn && vm.Courses.Count == 0 && vm.Messages.Count == 0, "Logout clears visible session data");
        await vm.Auth.SubmitAsync(TestAuthService.TestPassword);
        Check(vm.Courses.Count == 3, "Test account sign-in after logout works");
        var failing = new MainViewModel(new TestAuthService(), services, services, new FailingChat(services), desktop);
        await failing.Auth.SubmitAsync(TestAuthService.TestPassword);
        await failing.OpenCourseCommand.ExecuteAsync(failing.Courses.Single(c => c.Name == "Hệ điều hành"));
        failing.Question = "Bản nháp phải còn khi service lỗi";
        await failing.SendCommand.ExecuteAsync();
        Check(failing.Question == "Bản nháp phải còn khi service lỗi" && failing.Messages.Count == 0, "Failed request retains draft without partial message");
        Check(failing.HasError && !failing.IsSending, "Failed request displays error and restores send availability");
        failing.LogoutCommand.Execute(null);
        await Task.Delay(1600);
        await Dispatcher.Yield(DispatcherPriority.ApplicationIdle);
        Check(bindings.Errors.Count == 0, "No WPF binding errors in rendered views: " + string.Join(" | ", bindings.Errors));
        window.Close();
    }
    private static async Task Render(MainWindow window, string name, int width, int height, double dpi = 96)
    {
        var content = (FrameworkElement)window.Content;
        content.Width = width; content.Height = height;
        content.Measure(new Size(width, height)); content.Arrange(new Rect(0, 0, width, height));
        content.UpdateLayout();
        await Dispatcher.Yield(DispatcherPriority.ApplicationIdle);
        content.UpdateLayout();
        var target = new RenderTargetBitmap((int)(width * dpi / 96), (int)(height * dpi / 96), dpi, dpi, PixelFormats.Pbgra32);
        target.Render(content);
        var png = new PngBitmapEncoder(); png.Frames.Add(BitmapFrame.Create(target));
        using var output = File.Create(Path.Combine(root, name + ".png")); png.Save(output);
        Check(content.ActualWidth == width && content.ActualHeight == height, $"Offscreen layout {name}: {width}x{height}, {dpi} DPI");
    }
    private static T? FindVisual<T>(DependencyObject? parent, Func<T, bool> match) where T : DependencyObject
    {
        if (parent == null) return null;
        if (parent is T item && match(item)) return item;
        for (var i = 0; i < VisualTreeHelper.GetChildrenCount(parent); i++)
            if (FindVisual(VisualTreeHelper.GetChild(parent, i), match) is { } found) return found;
        return null;
    }
    private sealed class FakeDesktop : IDesktopService
    {
        public (string, string)? NewCourse { get; set; }
        public string[] PickDocuments() => [];
        public bool ConfirmDelete(string title, string message) => true;
        public (string Name, string Description)? CreateCourse() => NewCourse;
        public void Copy(string text) { }
        public void OpenDocument(string path) { }
    }
    private sealed class FailingChat(IChatService inner) : IChatService
    {
        public Task<IReadOnlyList<Conversation>> ListConversationsAsync(string? courseId = null, CancellationToken ct = default) => inner.ListConversationsAsync(courseId, ct);
        public Task<Conversation> AskAsync(string courseId, string? conversationId, string question, CancellationToken ct = default) => Task.FromException<Conversation>(new IOException("Lỗi ghi mô phỏng trong bài kiểm tra."));
    }
    private sealed class BindingListener : TraceListener
    {
        public List<string> Errors { get; } = [];
        public override void Write(string? message) { if (!string.IsNullOrWhiteSpace(message)) Errors.Add(message); }
        public override void WriteLine(string? message) => Write(message);
    }
}
