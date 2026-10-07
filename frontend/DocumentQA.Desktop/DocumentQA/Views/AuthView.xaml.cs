using System.Windows;
using System.Windows.Controls;
using DocumentQA.ViewModels;
namespace DocumentQA.Views;

public partial class AuthView : UserControl
{
    public AuthView() { InitializeComponent(); Loaded += (_, _) => EmailInput.Focus(); IsVisibleChanged += (_, _) => { if (!IsVisible) Clear(); }; DataContextChanged += (_, _) => Clear(); }
    private async void Submit(object sender, RoutedEventArgs e)
    {
        if (DataContext is AuthViewModel vm) await vm.SubmitAsync(PasswordInput.Password);
        if (!IsVisible) Clear();
    }
    private void Clear() => PasswordInput?.Clear();
    private async void PasswordKeyDown(object sender, System.Windows.Input.KeyEventArgs e)
    {
        if (e.Key != System.Windows.Input.Key.Enter) return;
        e.Handled = true;
        if (DataContext is AuthViewModel vm) await vm.SubmitAsync(PasswordInput.Password);
        if (!IsVisible) Clear();
    }
}
