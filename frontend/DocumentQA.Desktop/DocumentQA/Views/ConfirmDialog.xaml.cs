using System.Windows;
namespace DocumentQA.Views;

public partial class ConfirmDialog : Window
{
    public ConfirmDialog(string title, string message) { InitializeComponent(); Title = title; Heading.Text = title; Message.Text = message; DeleteButton.Content = title; Loaded += (_, _) => CancelButton.Focus(); }
    private void Confirm(object sender, RoutedEventArgs e) => DialogResult = true;
}
