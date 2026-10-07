using DocumentQA.Models;

namespace DocumentQA.Services;

public interface IAuthService
{
    Task<User> SignInAsync(string email, string password, CancellationToken ct = default);
    void SignOut();
}
public interface ICourseService
{
    Task<IReadOnlyList<Course>> ListCoursesAsync(CancellationToken ct = default);
    Task<Course> CreateCourseAsync(string name, string description, CancellationToken ct = default);
    Task DeleteCourseAsync(string id, CancellationToken ct = default);
}
public interface IDocumentService
{
    Task<IReadOnlyList<Document>> ListDocumentsAsync(string courseId, CancellationToken ct = default);
    Task<Document> UploadAsync(string courseId, string path, CancellationToken ct = default);
    Task ProcessAsync(string documentId, CancellationToken ct = default);
    Task DeleteDocumentAsync(string id, CancellationToken ct = default);
    Task<string?> ResolveSourceAsync(string courseId, string documentId, CancellationToken ct = default);
}
public interface IChatService
{
    Task<IReadOnlyList<Conversation>> ListConversationsAsync(string? courseId = null, CancellationToken ct = default);
    Task<Conversation> AskAsync(string courseId, string? conversationId, string question, CancellationToken ct = default);
}

public interface IDesktopService
{
    string[] PickDocuments();
    bool ConfirmDelete(string title, string message);
    (string Name, string Description)? CreateCourse();
    void Copy(string text);
    void OpenDocument(string path);
}
