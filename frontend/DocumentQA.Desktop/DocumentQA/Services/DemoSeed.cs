using System.IO;
using System.Text;
using DocumentQA.Models;

namespace DocumentQA.Services;

public static class DemoSeed
{
    public const string SqlExcerpt = "Khóa chính xác định duy nhất mỗi hàng trong bảng. Khóa ngoại tham chiếu đến khóa của bảng khác để duy trì toàn vẹn tham chiếu.";
    public const string MemoryExcerpt = "Bộ nhớ ảo ánh xạ địa chỉ ảo sang địa chỉ vật lý thông qua bảng trang. Khi trang chưa có trong RAM, hệ điều hành xử lý lỗi trang và nạp trang từ bộ nhớ phụ.";
    public static async Task<DemoData> CreateAsync(string filesRoot, CancellationToken ct)
    {
        var db = new Course { Name = "Cơ sở dữ liệu", Description = "Mô hình quan hệ, truy vấn SQL và thiết kế cơ sở dữ liệu." };
        var os = new Course { Name = "Hệ điều hành", Description = "Tiến trình, quản lý bộ nhớ và hệ thống tệp." };
        var analysis = new Course { Name = "Phân tích dữ liệu", Description = "Chuẩn bị dữ liệu và phương pháp phân tích." };
        var sql = new Document { CourseId = db.Id, Filename = "Ghi_chu_SQL.txt", StoredName = "sample-sql.txt", SampleKey = "sql", Status = DocumentProcessingStatus.Ready, Note = "Tài liệu mẫu đi kèm ứng dụng." };
        var memory = new Document { CourseId = os.Id, Filename = "Chuong_3_Bo_nho_ao.txt", StoredName = "sample-memory.txt", SampleKey = "memory", Status = DocumentProcessingStatus.Ready, Note = "Tài liệu mẫu đi kèm ứng dụng." };
        await File.WriteAllTextAsync(Path.Combine(filesRoot, sql.StoredName), "GHI CHÚ SQL\n\n1. Khóa và ràng buộc\n" + SqlExcerpt, Encoding.UTF8, ct);
        await File.WriteAllTextAsync(Path.Combine(filesRoot, memory.StoredName), "CHƯƠNG 3: BỘ NHỚ ẢO\n\n1. Phân trang\n" + MemoryExcerpt, Encoding.UTF8, ct);
        sql.Size = new FileInfo(Path.Combine(filesRoot, sql.StoredName)).Length;
        memory.Size = new FileInfo(Path.Combine(filesRoot, memory.StoredName)).Length;
        var pending = new Document { CourseId = db.Id, Filename = "Bai_tap_chuan_hoa.txt", StoredName = "sample-pending.txt", Status = DocumentProcessingStatus.Processing, Note = "Mô phỏng xử lý; tự hoàn tất khi mở môn." };
        var failed = new Document { CourseId = os.Id, Filename = "Ghi_chu_tien_trinh.txt", StoredName = "sample-failed.txt", Status = DocumentProcessingStatus.Failed, Note = "Tài liệu mẫu này không có nội dung. Xóa rồi thêm tệp khác." };
        await File.WriteAllTextAsync(Path.Combine(filesRoot, pending.StoredName), "Bài tập chuẩn hóa — dữ liệu minh họa.", ct);
        await File.WriteAllTextAsync(Path.Combine(filesRoot, failed.StoredName), "", ct);
        pending.Size = new FileInfo(Path.Combine(filesRoot, pending.StoredName)).Length;
        var data = new DemoData { Courses = [db, os, analysis], Documents = [sql, memory, pending, failed] };
        data.Conversations.Add(SeedConversation(db.Id, "Khóa chính và khóa ngoại khác nhau thế nào?", sql, SqlExcerpt, "1. Khóa và ràng buộc"));
        data.Conversations.Add(SeedConversation(os.Id, "Bộ nhớ ảo hoạt động như thế nào?", memory, MemoryExcerpt, "1. Phân trang"));
        return data;
    }
    private static Conversation SeedConversation(string course, string question, Document doc, string excerpt, string location) => new()
    {
        CourseId = course,
        Title = question,
        Messages = [new() { Role = "user", Text = question }, new() { Text = "**Dữ liệu minh họa**\n\n" + excerpt, Sources = [new() { DocumentId = doc.Id, Filename = doc.Filename, Location = location, Excerpt = excerpt }] }]
    };
}
