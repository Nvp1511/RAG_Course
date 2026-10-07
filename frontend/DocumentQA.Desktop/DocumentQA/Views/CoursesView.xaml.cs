using System.Windows.Controls;
namespace DocumentQA.Views;

public partial class CoursesView : UserControl
{
    public CoursesView() => InitializeComponent();
    public void FocusSearch() { SearchInput.Focus(); SearchInput.SelectAll(); }
}
