using System.IO;
using System.Text.Json;
using DocumentQA.Models;
using DocumentQA.Services;
using DocumentQA.ViewModels;

internal static class RegressionTests
{
    public static async Task RunAsync(string root, Action<bool, string> check)
    {
        var uiThread = Environment.CurrentManagedThreadId;
        var location = Path.Combine(root, "regression");
        var store = new DemoStore(location);
        var service = new DemoServices(store, new());
        check(await store.ReadAsync(_ => Environment.CurrentManagedThreadId) != uiThread, "Storage callbacks run off the UI thread");
        var created = await service.CreateCourseAsync("Cache isolation", "");
        var createdId = created.Id;
        created.Name = "Modified outside transaction";
        check((await service.ListCoursesAsync()).Single(c => c.Id == createdId).Name == "Cache isolation", "Returned mutation object cannot alter cached state");
        check((await new DemoServices(new DemoStore(location), new()).ListCoursesAsync()).Single(c => c.Id == createdId).Name == "Cache isolation", "Detached cache matches disk");

        var settingsPath = Path.Combine(root, "invalid-settings.json");
        await File.WriteAllTextAsync(settingsPath, "{\"AllowedExtensions\":null}");
        await ExpectError(() => Task.Run(() => AppSettings.Load(settingsPath)), check, "Null extension configuration rejected clearly");
        await File.WriteAllTextAsync(settingsPath, "null");
        await ExpectError(() => Task.Run(() => AppSettings.Load(settingsPath)), check, "Null configuration is not silently accepted");

        var invalidRoot = Path.Combine(root, "null-collection"); Directory.CreateDirectory(invalidRoot);
        var invalidJson = "{\"Version\":1,\"Courses\":null,\"Documents\":[],\"Conversations\":[]}";
        await File.WriteAllTextAsync(Path.Combine(invalidRoot, "demo.json"), invalidJson);
        await ExpectError(() => new DemoServices(new DemoStore(invalidRoot), new()).ListCoursesAsync(), check, "Structurally invalid JSON rejected");
        check(await File.ReadAllTextAsync(Path.Combine(invalidRoot, "demo.json")) == invalidJson, "Structural corruption never overwrites user data");
        var duplicateRoot = Path.Combine(root, "duplicate-ids"); Directory.CreateDirectory(duplicateRoot);
        var duplicate = new Course { Name = "Duplicate" };
        await File.WriteAllTextAsync(Path.Combine(duplicateRoot, "demo.json"), JsonSerializer.Serialize(new DemoData { Courses = [duplicate, duplicate] }));
        await ExpectError(() => new DemoServices(new DemoStore(duplicateRoot), new()).ListCoursesAsync(), check, "Duplicate stored IDs rejected");
        await ExpectError(() => Task.Run(() => store.SafeFile("sample.txt:payload")), check, "Alternate data stream path rejected");

        var prefsFile = Path.Combine(root, "preferences.json");
        var prefsStore = new LayoutPreferencesStore(prefsFile);
        await prefsStore.SaveAsync(new() { Width = 1200, Height = 780, DocumentPaneWidth = 336, Maximized = true });
        var prefs = await prefsStore.LoadAsync();
        check(prefs.Width == 1200 && prefs.Height == 780 && prefs.DocumentPaneWidth == 336 && prefs.Maximized, "Window and pane preferences survive reload");
        await File.WriteAllTextAsync(prefsFile, "broken");
        check((await prefsStore.LoadAsync()).DocumentPaneWidth == 280, "Corrupt optional preferences fall back safely");
        prefs = new() { Width = double.NaN, Height = -1, DocumentPaneWidth = double.PositiveInfinity }; prefs.Normalize();
        check(prefs.Width == 1440 && prefs.Height == 480 && prefs.DocumentPaneWidth == 280, "Invalid window sizes are normalized");
        check(new Document { Size = 36 }.SizeText == "36 B" && new Document { Size = 3 * 1024 * 1024 }.SizeText.Contains("MB"), "Small and large file sizes use correct units");

        var desktop = new TestDesktop();
        var controlled = new ControlledDocuments(service);
        var vm = new MainViewModel(new TestAuthService(), service, controlled, service, desktop);
        await vm.Auth.SubmitAsync(TestAuthService.TestPassword);
        var db = vm.Courses.Single(c => c.Name == "Cơ sở dữ liệu");
        var os = vm.Courses.Single(c => c.Name == "Hệ điều hành");
        vm.Search = "he dieu hanh";
        check(vm.CourseView.Cast<Course>().Single().Id == os.Id, "Unaccented Vietnamese search includes đ/d");
        vm.Search = "";
        await vm.OpenCourseCommand.ExecuteAsync(db);
        vm.Question = "Bản nháp môn cơ sở dữ liệu";
        await vm.OpenCourseCommand.ExecuteAsync(os);
        vm.Question = "Bản nháp hệ điều hành";
        await vm.OpenCourseCommand.ExecuteAsync(db);
        check(vm.Question == "Bản nháp môn cơ sở dữ liệu", "Switching courses preserves independent drafts");
        vm.CoursesCommand.Execute(null);
        await vm.OpenCourseCommand.ExecuteAsync(os);
        check(vm.Question == "Bản nháp hệ điều hành", "Draft survives returning through course list");

        var delayed = new TaskCompletionSource<IReadOnlyList<Document>>(TaskCreationOptions.RunContinuationsAsynchronously);
        controlled.DelayedCourse = db.Id; controlled.DelayedRead = delayed.Task;
        var older = vm.OpenCourseCommand.ExecuteAsync(db);
        check(vm.OpenCourseCommand.CanExecute(os), "Navigation remains available during a slow read");
        await vm.OpenCourseCommand.ExecuteAsync(os);
        delayed.SetException(new IOException("Old request failed"));
        await older;
        check(vm.CurrentCourse?.Id == os.Id && !vm.HasError && !vm.IsBusy, "Stale failure does not overwrite newer screen state");
        controlled.DelayedCourse = null;

        var original = Path.Combine(root, "regression-upload.txt"); await File.WriteAllTextAsync(original, "Test file");
        var bad = Path.Combine(root, "regression-invalid.bin"); await File.WriteAllTextAsync(bad, "Invalid type");
        await vm.OpenCourseCommand.ExecuteAsync(vm.Courses.Single(c => c.Id == createdId));
        await vm.UploadPathsAsync([bad, original]);
        check(vm.Documents.Count == 1 && vm.Documents[0].Status == DocumentProcessingStatus.Ready && vm.Error.Contains("regression-invalid.bin"), "Mixed upload batch retains successful files and reports failed file");
        vm.DismissErrorCommand.Execute(null);
        check(!vm.HasError, "Dismiss error leaves data untouched");
        var uploaded = vm.Documents.Single();
        var beforeRefresh = uploaded;
        await vm.RetryCommand.ExecuteAsync();
        check(ReferenceEquals(beforeRefresh, vm.Documents.Single()), "Refresh retains unchanged row instances");
        await vm.HistoryCommand.ExecuteAsync();
        await vm.UploadPathsAsync([original]);
        check((await service.ListDocumentsAsync(createdId)).Count == 1, "Hidden workspace cannot accept dropped files");
        await vm.OpenCourseCommand.ExecuteAsync(os);
        vm.Question = "Bộ nhớ ảo là gì?"; await vm.SendCommand.ExecuteAsync();
        var firstMessage = vm.Messages[0];
        vm.Question = "Giải thích phân trang?"; await vm.SendCommand.ExecuteAsync();
        check(vm.Messages.Count == 4 && ReferenceEquals(firstMessage, vm.Messages[0]), "New answer appends without recreating previous message controls");
        vm.CopyCommand.Execute(vm.Messages.Last());
        check(desktop.CopiedText == vm.Messages.Last().Text && vm.Notice.Length > 0, "Copy provides visible confirmation");
        vm.Question = "Draft in existing conversation";
        vm.NewConversationCommand.Execute(null);
        check(vm.Messages.Count == 0 && vm.Question == "", "Explicit new conversation opens a clean composer");

        var missingPath = await service.ResolveSourceAsync(createdId, uploaded.Id);
        // Only the test-created app-owned copy is moved; the original remains intact.
        File.Move(missingPath!, missingPath! + ".missing");
        check((await service.ListDocumentsAsync(createdId)).Single().Status == DocumentProcessingStatus.Failed, "Missing managed copy is not reported as ready");
        await ExpectError(() => service.AskAsync(createdId, null, "Question"), check, "Missing ready file cannot be used for a question");
        check(File.Exists(original), "Missing-copy test leaves original file intact");
        vm.LogoutCommand.Execute(null);
        await vm.Auth.SubmitAsync(TestAuthService.TestPassword);
        await vm.OpenCourseCommand.ExecuteAsync(os);
        check(vm.Question == "", "Logout removes session drafts");
        vm.Stop();
    }
    private static async Task ExpectError(Func<Task> action, Action<bool, string> check, string name)
    {
        try { await action(); }
        catch (Exception ex) when (ex is IOException or InvalidOperationException) { check(true, name); return; }
        check(false, name);
    }
    private sealed class TestDesktop : IDesktopService
    {
        public string CopiedText { get; private set; } = "";
        public string[] PickDocuments() => [];
        public bool ConfirmDelete(string title, string message) => true;
        public (string Name, string Description)? CreateCourse() => null;
        public void Copy(string text) => CopiedText = text;
        public void OpenDocument(string path) { }
    }
    private sealed class ControlledDocuments(IDocumentService inner) : IDocumentService
    {
        public string? DelayedCourse { get; set; }
        public Task<IReadOnlyList<Document>>? DelayedRead { get; set; }
        public Task<IReadOnlyList<Document>> ListDocumentsAsync(string courseId, CancellationToken ct = default) => courseId == DelayedCourse ? DelayedRead! : inner.ListDocumentsAsync(courseId, ct);
        public Task<Document> UploadAsync(string courseId, string path, CancellationToken ct = default) => inner.UploadAsync(courseId, path, ct);
        public Task ProcessAsync(string documentId, CancellationToken ct = default) => inner.ProcessAsync(documentId, ct);
        public Task DeleteDocumentAsync(string id, CancellationToken ct = default) => inner.DeleteDocumentAsync(id, ct);
        public Task<string?> ResolveSourceAsync(string courseId, string documentId, CancellationToken ct = default) => inner.ResolveSourceAsync(courseId, documentId, ct);
    }
}
