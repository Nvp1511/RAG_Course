using System.IO;
using DocumentQA.Models;
using DocumentQA.Services;

namespace DocumentQA.ViewModels;

public sealed class AuthViewModel : ObservableObject
{
    private readonly IAuthService service;
    private readonly Func<User, Task> enter;
    private bool busy;
    private string email = "", error = "";
    public string Email { get => email; set => Set(ref email, value); }
    public string Error { get => error; private set => Set(ref error, value); }
    public bool IsBusy { get => busy; private set { Set(ref busy, value); Raise(nameof(IsIdle)); } }
    public bool IsIdle => !IsBusy;
    public AsyncCommand SubmitCommand { get; }
    public AuthViewModel(IAuthService service, Func<User, Task> enter)
    {
        this.service = service;
        this.enter = enter;
        SubmitCommand = new(async parameter =>
        {
            if (parameter is not string password) return;
            await RunAsync(() => service.SignInAsync(Email, password));
        }, Report, _ => !IsBusy);
    }
    public Task SubmitAsync(string password) => RunAsync(() => service.SignInAsync(Email, password));
    private async Task RunAsync(Func<Task<User>> action)
    {
        if (IsBusy) return;
        IsBusy = true;
        Error = "";
        try { await enter(await action()); }
        catch (Exception ex) { Report(ex); }
        finally { IsBusy = false; }
    }
    private void Report(Exception ex) => Error = ex is IOException ? "Không tải được dữ liệu. Kiểm tra quyền truy cập AppData rồi thử lại. " + ex.Message : ex.Message;
}
