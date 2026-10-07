using System.Windows.Controls;
namespace DocumentQA.Views;

public partial class HistoryView : UserControl
{
    public HistoryView() => InitializeComponent();
    public void FocusSearch() { SearchInput.Focus(); SearchInput.SelectAll(); }
}
