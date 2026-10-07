using System.ComponentModel;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Threading;
using DocumentQA.ViewModels;
namespace DocumentQA.Views;

public partial class WorkspaceView : UserControl
{
    private MainViewModel? model;
    private bool followingBottom = true;
    private IInputElement? sourcePreviousFocus;
    public WorkspaceView()
    {
        InitializeComponent();
        DataContextChanged += (_, _) =>
        {
            if (model != null) model.PropertyChanged -= ModelChanged;
            model = DataContext as MainViewModel;
            if (model != null) model.PropertyChanged += ModelChanged;
            ArrangePanels();
        };
    }
    private void ModelChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName is nameof(MainViewModel.DocumentsOpen) or nameof(MainViewModel.SourceOpen) or nameof(MainViewModel.DocumentPaneWidth)) ArrangePanels();
        if (e.PropertyName == nameof(MainViewModel.SourceOpen))
        {
            if (model?.SourceOpen == true) { sourcePreviousFocus = Keyboard.FocusedElement; Dispatcher.BeginInvoke(() => CloseSourceButton.Focus(), DispatcherPriority.Input); }
            else sourcePreviousFocus?.Focus();
        }
        if (e.PropertyName == nameof(MainViewModel.CurrentCourse)) followingBottom = true;
        if (e.PropertyName == nameof(MainViewModel.MessagesEmpty) && followingBottom) Dispatcher.BeginInvoke(() => ChatScroll.ScrollToEnd(), DispatcherPriority.Loaded);
    }
    private void ArrangePanels()
    {
        if (model == null) return;
        // Hide the auxiliary document pane on compact windows; keep the composer unobscured.
        var show = model.DocumentsOpen && !(model.SourceOpen && ActualWidth < 1120);
        DocumentsColumn.Width = new(show ? Math.Min(model.DocumentPaneWidth, Math.Max(220, ActualWidth * .32)) : 0);
        SplitterColumn.Width = new(show ? 5 : 0);
        DocumentPanel.Visibility = PanelSplitter.Visibility = show ? Visibility.Visible : Visibility.Collapsed;
        SourcePanel.Width = ActualWidth >= 1120 ? 320 : Math.Min(320, Math.Max(280, ActualWidth * .32));
        SourceColumn.Width = new(model.SourceOpen ? SourcePanel.Width : 0);
        Grid.SetColumn(SourcePanel, 3);
    }
    private void WorkspaceSizeChanged(object sender, SizeChangedEventArgs e) => ArrangePanels();
    private void SplitterCompleted(object sender, DragCompletedEventArgs e) { if (model != null) model.DocumentPaneWidth = DocumentsColumn.ActualWidth; ArrangePanels(); }
    public void FocusSearch() { Dispatcher.BeginInvoke(() => { SearchInput.Focus(); SearchInput.SelectAll(); }, DispatcherPriority.Input); }
    private void QuestionKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key != Key.Enter || Keyboard.Modifiers.HasFlag(ModifierKeys.Shift)) return;
        e.Handled = true;
        if (model?.SendCommand.CanExecute(null) == true) model.SendCommand.Execute(null);
    }
    private void ChatScrollChanged(object sender, ScrollChangedEventArgs e)
    {
        if (e.ExtentHeightChange == 0) followingBottom = ChatScroll.VerticalOffset >= ChatScroll.ScrollableHeight - 24;
        else if (followingBottom) ChatScroll.ScrollToEnd();
    }
    private void DocumentDragOver(object sender, DragEventArgs e) { e.Effects = e.Data.GetDataPresent(DataFormats.FileDrop) && model is { SignedIn: true, IsWorkspace: true, IsUploading: false, IsBusy: false } ? DragDropEffects.Copy : DragDropEffects.None; e.Handled = true; }
    private async void DocumentDrop(object sender, DragEventArgs e) { e.Handled = true; if (model != null && e.Data.GetData(DataFormats.FileDrop) is string[] paths) await model.UploadPathsAsync(paths); }
}
