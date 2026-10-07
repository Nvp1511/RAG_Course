using System.Diagnostics;
using System.Windows;
using System.Windows.Input;
using Microsoft.Win32;
using DocumentQA.Views;

namespace DocumentQA.Services;

public sealed class WindowsDesktopService(AppSettings settings) : IDesktopService
{
    public string[] PickDocuments()
    {
        var dialog = new OpenFileDialog { Title = "Thêm tài liệu vào môn học", Multiselect = true, CheckFileExists = true, Filter = "Tài liệu hỗ trợ|" + string.Join(";", settings.AllowedExtensions.Select(x => "*" + x)) };
        return dialog.ShowDialog(Application.Current.MainWindow) == true ? dialog.FileNames : [];
    }
    public bool ConfirmDelete(string title, string message)
    {
        var focus = Keyboard.FocusedElement;
        var dialog = new ConfirmDialog(title, message) { Owner = Application.Current.MainWindow };
        var result = dialog.ShowDialog() == true;
        focus?.Focus();
        return result;
    }
    public (string Name, string Description)? CreateCourse()
    {
        var focus = Keyboard.FocusedElement;
        var dialog = new CreateCourseDialog { Owner = Application.Current.MainWindow };
        var result = dialog.ShowDialog() == true ? (dialog.Model.Name.Trim(), dialog.Model.Description.Trim()) : ((string, string)?)null;
        focus?.Focus();
        return result;
    }
    public void Copy(string text) => Clipboard.SetText(text);
    public void OpenDocument(string path) => Process.Start(new ProcessStartInfo(path) { UseShellExecute = true });
}
