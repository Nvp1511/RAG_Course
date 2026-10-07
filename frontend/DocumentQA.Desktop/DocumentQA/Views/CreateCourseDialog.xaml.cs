using System.Windows;
using DocumentQA.ViewModels;
namespace DocumentQA.Views;

public partial class CreateCourseDialog : Window
{
    public CreateCourseViewModel Model { get; }
    public CreateCourseDialog() { InitializeComponent(); DataContext = Model = new(() => DialogResult = true); Loaded += (_, _) => NameInput.Focus(); }
}
