using System.Collections.ObjectModel;
using System.IO;
using System.Globalization;
using System.Text;
using System.ComponentModel;
using System.Windows.Data;
using DocumentQA.Models;
using DocumentQA.Services;

namespace DocumentQA.ViewModels;

public sealed class MainViewModel : ObservableObject
{
    private readonly IAuthService auth;
    private readonly ICourseService courses;
    private readonly IDocumentService documents;
    private readonly IChatService chat;
    private readonly IDesktopService desktop;
    private CancellationTokenSource session = new();
    private int navigation;
    private bool signedIn, busy, sending, uploading, sourceOpen, documentsOpen = true, sidebarOpen = true;
    private string page = "Courses", search = "", documentSearch = "", historySearch = "", error = "", question = "", uploadStatus = "", sourceStatus = "";
    private Course? course;
    private Conversation? conversation;
    private SourceCitation? source;
    private string? sourcePath;
    private User? user;
    private readonly Dictionary<string, string> drafts = [];
    private double documentPaneWidth = 280;
    private string notice = "";
    public AuthViewModel Auth { get; private set; }
    public ObservableCollection<Course> Courses { get; } = [];
    public ObservableCollection<Document> Documents { get; } = [];
    public ObservableCollection<Conversation> History { get; } = [];
    public ObservableCollection<ChatMessage> Messages { get; } = [];
    public ICollectionView CourseView { get; }
    public ICollectionView DocumentView { get; }
    public ICollectionView HistoryView { get; }
    public bool SignedIn { get => signedIn; private set { Set(ref signedIn, value); Raise(nameof(SignedOut)); } }
    public bool SignedOut => !SignedIn;
    public User? User { get => user; private set => Set(ref user, value); }
    public string Page { get => page; private set { Set(ref page, value); Raise(nameof(IsCourses)); Raise(nameof(IsWorkspace)); Raise(nameof(IsHistory)); } }
    public bool IsCourses => Page == "Courses";
    public bool IsWorkspace => Page == "Workspace";
    public bool IsHistory => Page == "History";
    public bool IsBusy { get => busy; private set => Set(ref busy, value); }
    public bool IsSending { get => sending; private set => Set(ref sending, value); }
    public bool IsUploading { get => uploading; private set => Set(ref uploading, value); }
    public bool SourceOpen { get => sourceOpen; set => Set(ref sourceOpen, value); }
    public bool DocumentsOpen { get => documentsOpen; set => Set(ref documentsOpen, value); }
    public bool SidebarOpen { get => sidebarOpen; set => Set(ref sidebarOpen, value); }
    public double DocumentPaneWidth { get => documentPaneWidth; set => Set(ref documentPaneWidth, Math.Clamp(value, 220, 360)); }
    public string Notice { get => notice; private set => Set(ref notice, value); }
    public string Error { get => error; private set { Set(ref error, value); Raise(nameof(HasError)); } }
    public bool HasError => Error.Length > 0;
    public string Search { get => search; set { Set(ref search, value); CourseView.Refresh(); Raise(nameof(CoursesEmpty)); Raise(nameof(CourseEmptyText)); } }
    public string DocumentSearch { get => documentSearch; set { Set(ref documentSearch, value); DocumentView.Refresh(); Raise(nameof(DocumentsEmpty)); Raise(nameof(DocumentEmptyText)); } }
    public string HistorySearch { get => historySearch; set { Set(ref historySearch, value); HistoryView.Refresh(); Raise(nameof(HistoryEmpty)); Raise(nameof(HistoryEmptyText)); } }
    public string Question { get => question; set => Set(ref question, value); }
    public string UploadStatus { get => uploadStatus; private set => Set(ref uploadStatus, value); }
    public string SourceStatus { get => sourceStatus; private set => Set(ref sourceStatus, value); }
    public Course? CurrentCourse { get => course; private set => Set(ref course, value); }
    public SourceCitation? SelectedSource { get => source; private set => Set(ref source, value); }
    public string ConversationTitle => conversation?.Title ?? "Cuộc trò chuyện mới";
    public string HistoryTitle { get; private set; } = "Lịch sử trò chuyện";
    public bool CoursesEmpty => CourseView.IsEmpty;
    public bool DocumentsEmpty => DocumentView.IsEmpty;
    public bool HistoryEmpty => HistoryView.IsEmpty;
    public bool MessagesEmpty => Messages.Count == 0;
    public string CourseEmptyText => Courses.Count == 0 ? "Chưa có môn học. Tạo môn đầu tiên để thêm tài liệu." : "Không có môn học khớp với tìm kiếm.";
    public string DocumentEmptyText => Documents.Count == 0 ? "Chưa có tài liệu. Thêm tệp để bắt đầu." : "Không tìm thấy tài liệu. Thử tên khác hoặc xóa bộ lọc.";
    public string HistoryEmptyText => string.IsNullOrWhiteSpace(HistorySearch) ? "Chưa có cuộc trò chuyện. Mở một môn để đặt câu hỏi." : "Không có cuộc trò chuyện khớp với tìm kiếm.";
    public string DocumentSummary => $"{Documents.Count} tài liệu · {Documents.Count(d => d.Status == DocumentProcessingStatus.Ready)} sẵn sàng";
    public string CourseSummary => $"{Courses.Count} môn học trong không gian cá nhân";
    public string SuggestedQuestion => CurrentCourse?.Name == "Cơ sở dữ liệu" ? "Khóa chính và khóa ngoại khác nhau thế nào?" : CurrentCourse?.Name == "Hệ điều hành" ? "Bộ nhớ ảo hoạt động như thế nào?" : "";
    public bool HasSuggestedQuestion => SuggestedQuestion.Length > 0;
    public string Scope => Documents.Count(d => d.Status == DocumentProcessingStatus.Ready) is var count && count > 0
        ? $"Đang hỏi trong {count} tài liệu sẵn sàng"
        : "Chưa có tài liệu sẵn sàng. Thêm tài liệu hoặc chờ xử lý.";
    public AsyncCommand OpenCourseCommand { get; }
    public AsyncCommand CreateCourseCommand { get; }
    public AsyncCommand DeleteCourseCommand { get; }
    public AsyncCommand UploadCommand { get; }
    public AsyncCommand DeleteDocumentCommand { get; }
    public AsyncCommand SendCommand { get; }
    public AsyncCommand HistoryCommand { get; }
    public AsyncCommand CourseHistoryCommand { get; }
    public AsyncCommand OpenConversationCommand { get; }
    public AsyncCommand SourceCommand { get; }
    public AsyncCommand OpenSourceCommand { get; }
    public AsyncCommand RetryCommand { get; }
    public RelayCommand CoursesCommand { get; }
    public RelayCommand LogoutCommand { get; }
    public RelayCommand NewConversationCommand { get; }
    public RelayCommand CloseSourceCommand { get; }
    public RelayCommand ToggleDocumentsCommand { get; }
    public RelayCommand ToggleSidebarCommand { get; }
    public RelayCommand CopyCommand { get; }
    public RelayCommand DismissErrorCommand { get; }
    public RelayCommand SuggestQuestionCommand { get; }
    public MainViewModel(IAuthService auth, ICourseService courses, IDocumentService documents, IChatService chat, IDesktopService desktop)
    {
        this.auth = auth; this.courses = courses; this.documents = documents; this.chat = chat; this.desktop = desktop;
        Auth = new(auth, EnterAsync);
        CourseView = CollectionViewSource.GetDefaultView(Courses);
        DocumentView = CollectionViewSource.GetDefaultView(Documents);
        HistoryView = CollectionViewSource.GetDefaultView(History);
        CourseView.Filter = x => x is Course c && Contains(c.Name + " " + c.Description, Search);
        DocumentView.Filter = x => x is Document d && Contains(d.Filename, DocumentSearch);
        HistoryView.Filter = x => x is Conversation c && Contains(c.Title + " " + c.CourseName, HistorySearch);
        OpenCourseCommand = new(async x => { if (x is Course c) await OpenCourseAsync(c); }, Report, _ => SignedIn, allowConcurrent: true);
        CreateCourseCommand = GuardedCommand(async (_, ct) =>
        {
            var result = desktop.CreateCourse();
            if (result == null) return;
            var created = await courses.CreateCourseAsync(result.Value.Name, result.Value.Description, ct);
            ct.ThrowIfCancellationRequested();
            Search = "";
            await RefreshCoursesAsync(ct);
            await OpenCourseAsync(created);
        }, _ => SignedIn && !IsBusy);
        DeleteCourseCommand = GuardedCommand(async (x, ct) =>
        {
            if (x is not Course c || !desktop.ConfirmDelete("Xóa môn học", $"Xóa môn “{c.Name}”?\n\nDanh sách tài liệu và lịch sử trò chuyện của môn sẽ bị xóa. Tệp gốc của bạn được giữ nguyên.")) return;
            await courses.DeleteCourseAsync(c.Id, ct);
            ct.ThrowIfCancellationRequested();
            if (CurrentCourse?.Id == c.Id) { ShowCourses(); CurrentCourse = null; conversation = null; Documents.Clear(); Messages.Clear(); }
            foreach (var key in drafts.Keys.Where(k => k.StartsWith(c.Id + "/", StringComparison.Ordinal)).ToArray()) drafts.Remove(key);
            await RefreshCoursesAsync(ct);
        }, _ => SignedIn && !IsBusy && !IsUploading && !IsSending);
        UploadCommand = new(async _ => await UploadPathsAsync(desktop.PickDocuments()), Report, _ => IsWorkspace && CurrentCourse != null && !IsUploading && !IsBusy);
        DeleteDocumentCommand = GuardedCommand(async (x, ct) =>
        {
            if (x is not Document d || !desktop.ConfirmDelete("Xóa tài liệu", $"Xóa “{d.Filename}” khỏi môn học?\n\nNguồn trong hội thoại cũ sẽ không còn mở được. Tệp gốc của bạn được giữ nguyên.")) return;
            var ticket = navigation;
            await documents.DeleteDocumentAsync(d.Id, ct);
            ct.ThrowIfCancellationRequested();
            await RefreshDocumentsAsync(d.CourseId, ticket, ct);
            await RefreshCoursesAsync(ct);
            if (SelectedSource?.DocumentId == d.Id) { sourcePath = null; SourceStatus = "Tài liệu đã bị xóa. Đoạn trích dưới đây được lưu từ hội thoại cũ."; }
        }, _ => SignedIn && !IsBusy && !IsUploading && !IsSending);
        SendCommand = new(async _ => await SendAsync(), Report, _ => IsWorkspace && !IsBusy && !IsSending && !string.IsNullOrWhiteSpace(Question) && Documents.Any(d => d.Status == DocumentProcessingStatus.Ready));
        HistoryCommand = new(async _ => await ShowHistoryAsync(null), Report, _ => SignedIn, allowConcurrent: true);
        CourseHistoryCommand = new(async _ => await ShowHistoryAsync(CurrentCourse?.Id), Report, _ => IsWorkspace && CurrentCourse != null);
        OpenConversationCommand = new(async x => { if (x is Conversation c) await OpenConversationAsync(c); }, Report, _ => SignedIn, allowConcurrent: true);
        SourceCommand = new(async x => { if (x is SourceCitation s) await SelectSourceAsync(s); }, Report, _ => IsWorkspace, allowConcurrent: true);
        OpenSourceCommand = GuardedCommand(async (_, ct) =>
        {
            if (SelectedSource == null || CurrentCourse == null) return;
            var selected = SelectedSource;
            var path = await documents.ResolveSourceAsync(CurrentCourse.Id, selected.DocumentId, ct);
            ct.ThrowIfCancellationRequested();
            if (!SourceOpen || SelectedSource != selected) return;
            if (path == null) { sourcePath = null; SourceStatus = "Tài liệu đã bị xóa hoặc bản sao không còn trên máy."; return; }
            desktop.OpenDocument(path);
        }, _ => SignedIn && sourcePath != null && SourceOpen);
        RetryCommand = GuardedCommand(async (_, ct) => { Error = ""; await RefreshCoursesAsync(ct); if (IsWorkspace && CurrentCourse != null) { await RefreshDocumentsAsync(CurrentCourse.Id, navigation, ct); await ResumeProcessingAsync(CurrentCourse.Id, navigation, ct); } else if (IsHistory) await ShowHistoryAsync(historyCourseId); }, _ => !IsBusy && SignedIn);
        CoursesCommand = new(_ => ShowCourses(), _ => SignedIn);
        LogoutCommand = new(_ => Logout(), _ => SignedIn);
        NewConversationCommand = new(_ => { SaveDraft(); navigation++; conversation = null; Messages.Clear(); drafts.Remove(DraftKey); Question = ""; SourceOpen = false; Error = ""; Notice = ""; Raise(nameof(ConversationTitle)); Raise(nameof(MessagesEmpty)); }, _ => SignedIn && IsWorkspace && !IsSending && !IsBusy);
        CloseSourceCommand = new(_ => SourceOpen = false);
        ToggleDocumentsCommand = new(_ =>
        {
            if (SourceOpen) { SourceOpen = false; DocumentsOpen = true; }
            else DocumentsOpen = !DocumentsOpen;
        });
        ToggleSidebarCommand = new(_ => SidebarOpen = !SidebarOpen);
        CopyCommand = new(x => { try { if (x is ChatMessage m) { desktop.Copy(m.Text); Notice = "Đã sao chép câu trả lời."; } } catch (Exception ex) { Report(ex); } });
        DismissErrorCommand = new(_ => Error = "");
        SuggestQuestionCommand = new(_ => Question = SuggestedQuestion, _ => HasSuggestedQuestion && !IsSending);
    }
    private static bool Contains(string value, string query) => SearchText(value).Contains(SearchText(query.Trim()), StringComparison.OrdinalIgnoreCase);
    private static string SearchText(string value)
    {
        var result = new StringBuilder(value.Length);
        foreach (var c in value.Normalize(NormalizationForm.FormD))
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark) result.Append(c is 'đ' or 'Đ' ? 'd' : c);
        return result.ToString();
    }
    private string DraftKey => $"{CurrentCourse?.Id}/{conversation?.Id ?? "new"}";
    private void SaveDraft() { if (SignedIn && IsWorkspace && CurrentCourse != null) { if (string.IsNullOrWhiteSpace(Question)) drafts.Remove(DraftKey); else drafts[DraftKey] = Question; } }
    private AsyncCommand GuardedCommand(Func<object?, CancellationToken, Task> action, Predicate<object?> canExecute) => new(async parameter =>
    {
        var ct = session.Token; var ticket = navigation;
        try { await action(parameter, ct); }
        catch (OperationCanceledException) { }
        catch (Exception ex) { if (!ct.IsCancellationRequested && ticket == navigation) Report(ex); }
    }, Report, canExecute);
    private async Task EnterAsync(User user)
    {
        session.Dispose(); session = new();
        await RefreshCoursesAsync();
        User = user; SignedIn = true; ShowCourses();
    }
    private void Logout()
    {
        session.Cancel(); navigation++; auth.SignOut();
        drafts.Clear();
        SignedIn = false; IsBusy = false; User = null; CurrentCourse = null; conversation = null;
        Courses.Clear(); Documents.Clear(); Messages.Clear(); History.Clear();
        Question = ""; Search = ""; Error = ""; Notice = ""; SourceOpen = false; sourcePath = null; SelectedSource = null;
        Auth = new(auth, EnterAsync); Raise(nameof(Auth));
    }
    public void Stop() { session.Cancel(); navigation++; }
    private void ShowCourses() { SaveDraft(); navigation++; IsBusy = false; Page = "Courses"; Error = ""; Notice = ""; SourceOpen = false; }
    private async Task RefreshCoursesAsync(CancellationToken? requestToken = null)
    {
        var token = requestToken ?? session.Token;
        var result = await courses.ListCoursesAsync(token);
        token.ThrowIfCancellationRequested();
        Sync(Courses, result, c => c.Id, (a, b) => a.Name == b.Name && a.Description == b.Description && a.UpdatedAt == b.UpdatedAt && a.DocumentCount == b.DocumentCount);
        Raise(nameof(CoursesEmpty)); Raise(nameof(CourseEmptyText)); Raise(nameof(CourseSummary));
    }
    private async Task<int> OpenCourseAsync(Course target)
    {
        SaveDraft();
        var ct = session.Token;
        int ticket = ++navigation;
        CurrentCourse = target; Page = "Workspace"; IsBusy = true; Error = "";
        conversation = null; Messages.Clear(); Documents.Clear(); Question = drafts.GetValueOrDefault(DraftKey, ""); DocumentSearch = ""; SourceOpen = false; Notice = "";
        Raise(nameof(DocumentSummary)); Raise(nameof(SuggestedQuestion)); Raise(nameof(HasSuggestedQuestion));
        Raise(nameof(ConversationTitle)); Raise(nameof(MessagesEmpty)); Raise(nameof(Scope)); Raise(nameof(DocumentsEmpty));
        try { await RefreshDocumentsAsync(target.Id, ticket, ct); }
        catch (OperationCanceledException) { }
        catch (Exception ex) { if (ticket == navigation && !ct.IsCancellationRequested) Report(ex); }
        finally { if (ticket == navigation) IsBusy = false; }
        if (ticket == navigation && !ct.IsCancellationRequested && !HasError) _ = ResumeProcessingAsync(target.Id, ticket, ct);
        return ticket;
    }
    private async Task RefreshDocumentsAsync(string id, int ticket, CancellationToken? requestToken = null)
    {
        var ct = requestToken ?? session.Token;
        var result = await documents.ListDocumentsAsync(id, ct);
        ct.ThrowIfCancellationRequested();
        if (ticket != navigation || CurrentCourse?.Id != id || !SignedIn) return;
        Sync(Documents, result, d => d.Id, (a, b) => a.Filename == b.Filename && a.Size == b.Size && a.Status == b.Status && a.Note == b.Note && a.UploadedAt == b.UploadedAt);
        Raise(nameof(DocumentsEmpty)); Raise(nameof(Scope)); Raise(nameof(DocumentSummary)); Raise(nameof(DocumentEmptyText));
        System.Windows.Input.CommandManager.InvalidateRequerySuggested();
    }
    private readonly HashSet<string> processing = [];
    private async Task ResumeProcessingAsync(string id, int ticket, CancellationToken ct)
    {
        try
        {
            var pending = (await documents.ListDocumentsAsync(id, ct)).Where(d => d.Status is DocumentProcessingStatus.Uploaded or DocumentProcessingStatus.Processing).ToList();
            foreach (var d in pending)
            {
                if (!processing.Add(d.Id)) continue;
                try
                {
                    var work = documents.ProcessAsync(d.Id, ct);
                    try { if (SignedIn && IsWorkspace && CurrentCourse?.Id == id && !ct.IsCancellationRequested) await RefreshDocumentsAsync(id, navigation, ct); }
                    finally { await work; }
                }
                finally { processing.Remove(d.Id); }
                if (SignedIn && IsWorkspace && CurrentCourse?.Id == id && !ct.IsCancellationRequested) await RefreshDocumentsAsync(id, navigation, ct);
            }
        }
        catch (OperationCanceledException) { }
        catch (Exception ex) { if (ticket == navigation) Report(ex); }
    }
    public async Task UploadPathsAsync(IEnumerable<string> paths)
    {
        if (!SignedIn || !IsWorkspace || IsBusy || CurrentCourse == null || IsUploading) return;
        var selected = paths.ToArray(); if (selected.Length == 0) return;
        var id = CurrentCourse.Id; var courseName = CurrentCourse.Name; var ticket = navigation; var ct = session.Token;
        IsUploading = true; Error = "";
        var failures = new List<string>();
        try
        {
            for (int i = 0; i < selected.Length; i++)
            {
                ct.ThrowIfCancellationRequested();
                UploadStatus = $"{courseName} · Đang sao chép tệp {i + 1}/{selected.Length}…";
                try { await documents.UploadAsync(id, selected[i], ct); }
                catch (OperationCanceledException) { throw; }
                catch (Exception ex) { failures.Add($"{System.IO.Path.GetFileName(selected[i])}: {Friendly(ex)}"); }
                await RefreshDocumentsAsync(id, ticket, ct);
            }
            await RefreshCoursesAsync(ct);
            if (ticket == navigation) Error = string.Join("\n", failures);
            UploadStatus = $"{courseName} · Đang xử lý tệp…";
            await ResumeProcessingAsync(id, ticket, ct);
        }
        catch (OperationCanceledException) { }
        catch (Exception ex) { if (ticket == navigation) Report(ex); }
        finally { IsUploading = false; UploadStatus = ""; }
    }
    private async Task SendAsync()
    {
        if (CurrentCourse == null) return;
        var ticket = navigation; var id = CurrentCourse.Id; var draft = Question; var key = DraftKey; var ct = session.Token;
        IsSending = true; Error = "";
        try
        {
            var result = await chat.AskAsync(id, conversation?.Id, draft, ct);
            ct.ThrowIfCancellationRequested();
            if (drafts.GetValueOrDefault(key) == draft) drafts.Remove(key);
            if (ticket != navigation || !SignedIn) return;
            conversation = result;
            if (Messages.Count <= result.Messages.Count && Messages.Select((m, i) => m.Text == result.Messages[i].Text && m.Role == result.Messages[i].Role).All(x => x))
            { foreach (var m in result.Messages.Skip(Messages.Count)) Messages.Add(m); }
            else Replace(Messages, result.Messages);
            if (Question == draft) Question = "";
            Raise(nameof(ConversationTitle)); Raise(nameof(MessagesEmpty));
        }
        catch (OperationCanceledException) { }
        catch (Exception ex) { if (ticket == navigation) Report(ex); }
        finally { IsSending = false; }
    }
    private string? historyCourseId;
    private async Task ShowHistoryAsync(string? courseId)
    {
        SaveDraft();
        var ct = session.Token;
        var ticket = ++navigation; historyCourseId = courseId;
        Page = "History"; History.Clear(); HistorySearch = ""; IsBusy = true; Error = ""; SourceOpen = false;
        HistoryTitle = courseId == null ? "Lịch sử trò chuyện" : $"Lịch sử · {CurrentCourse?.Name}"; Raise(nameof(HistoryTitle)); Raise(nameof(HistoryEmpty));
        try
        {
            var result = await chat.ListConversationsAsync(courseId, ct);
            ct.ThrowIfCancellationRequested();
            if (ticket == navigation) { Replace(History, result); Raise(nameof(HistoryEmpty)); }
        }
        catch (OperationCanceledException) { }
        catch (Exception ex) { if (ticket == navigation && !ct.IsCancellationRequested) Report(ex); }
        finally { if (ticket == navigation) IsBusy = false; }
    }
    private async Task OpenConversationAsync(Conversation item)
    {
        var target = Courses.FirstOrDefault(c => c.Id == item.CourseId) ?? throw new InvalidOperationException("Môn học đã bị xóa.");
        var ticket = await OpenCourseAsync(target);
        if (ticket != navigation || !IsWorkspace || CurrentCourse?.Id != item.CourseId) return;
        conversation = item; Question = drafts.GetValueOrDefault(DraftKey, ""); Replace(Messages, item.Messages); Raise(nameof(ConversationTitle)); Raise(nameof(MessagesEmpty));
    }
    private async Task SelectSourceAsync(SourceCitation selected)
    {
        if (CurrentCourse == null) return;
        var ticket = navigation; SelectedSource = selected; SourceOpen = true; sourcePath = null;
        SourceStatus = "Đang kiểm tra nguồn…";
        var ct = session.Token;
        string? path;
        try { path = await documents.ResolveSourceAsync(CurrentCourse.Id, selected.DocumentId, ct); ct.ThrowIfCancellationRequested(); }
        catch (OperationCanceledException) { return; }
        catch (Exception ex) { if (ticket == navigation && SelectedSource == selected) SourceStatus = Friendly(ex); return; }
        if (ticket != navigation || SelectedSource != selected) return;
        sourcePath = path;
        SourceStatus = path == null ? "Tài liệu đã bị xóa hoặc bản sao không còn trên máy. Đoạn trích được giữ từ lịch sử." : "Nguồn đang chọn · Tài liệu mẫu có trên máy";
        System.Windows.Input.CommandManager.InvalidateRequerySuggested();
    }
    private void Report(Exception ex) => Error = Friendly(ex);
    private static string Friendly(Exception ex) => ex switch
    {
        UnauthorizedAccessException => "Không có quyền đọc hoặc ghi tệp. Kiểm tra quyền truy cập rồi thử lại.",
        IOException => "Không đọc hoặc lưu được dữ liệu. " + ex.Message,
        _ => ex.Message
    };
    private static void Replace<T>(ObservableCollection<T> target, IEnumerable<T> values) { target.Clear(); foreach (var value in values) target.Add(value); }
    private static void Sync<T>(ObservableCollection<T> target, IReadOnlyList<T> values, Func<T, string> key, Func<T, T, bool> equal)
    {
        var wanted = values.Select(key).ToHashSet();
        for (var i = target.Count - 1; i >= 0; i--) if (!wanted.Contains(key(target[i]))) target.RemoveAt(i);
        for (var i = 0; i < values.Count; i++)
        {
            var existing = -1;
            for (var j = i; j < target.Count; j++) if (key(target[j]) == key(values[i])) { existing = j; break; }
            if (existing < 0) target.Insert(i, values[i]);
            else { if (existing != i) target.Move(existing, i); if (!equal(target[i], values[i])) target[i] = values[i]; }
        }
    }
}
