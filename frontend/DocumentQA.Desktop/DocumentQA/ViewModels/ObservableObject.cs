using System.ComponentModel;
using System.Runtime.CompilerServices;
using System.Windows.Input;

namespace DocumentQA.ViewModels;

public abstract class ObservableObject : INotifyPropertyChanged
{
    public event PropertyChangedEventHandler? PropertyChanged;
    protected bool Set<T>(ref T field, T value, [CallerMemberName] string name = "")
    {
        if (EqualityComparer<T>.Default.Equals(field, value)) return false;
        field = value;
        Raise(name);
        CommandManager.InvalidateRequerySuggested();
        return true;
    }
    protected void Raise([CallerMemberName] string name = "") => PropertyChanged?.Invoke(this, new(name));
}

public sealed class RelayCommand(Action<object?> action, Predicate<object?>? canExecute = null) : ICommand
{
    public event EventHandler? CanExecuteChanged { add => CommandManager.RequerySuggested += value; remove => CommandManager.RequerySuggested -= value; }
    public bool CanExecute(object? parameter) => canExecute?.Invoke(parameter) ?? true;
    public void Execute(object? parameter) { if (CanExecute(parameter)) action(parameter); }
}

public sealed class AsyncCommand(Func<object?, Task> action, Action<Exception> onError, Predicate<object?>? canExecute = null, bool allowConcurrent = false) : ICommand
{
    private int running;
    public event EventHandler? CanExecuteChanged { add => CommandManager.RequerySuggested += value; remove => CommandManager.RequerySuggested -= value; }
    public bool CanExecute(object? parameter) => (running == 0 || allowConcurrent) && (canExecute?.Invoke(parameter) ?? true);
    public async void Execute(object? parameter) => await ExecuteAsync(parameter);
    public async Task ExecuteAsync(object? parameter = null)
    {
        if (!CanExecute(parameter)) return;
        running++;
        CommandManager.InvalidateRequerySuggested();
        try { await action(parameter); }
        catch (OperationCanceledException) { }
        catch (Exception ex) { onError(ex); }
        finally { running--; CommandManager.InvalidateRequerySuggested(); }
    }
}
