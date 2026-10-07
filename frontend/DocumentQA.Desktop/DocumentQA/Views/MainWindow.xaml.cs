using System.Windows;
using System.Windows.Input;
using System.ComponentModel;
using System.IO;
using DocumentQA.Services;
using DocumentQA.ViewModels;
namespace DocumentQA.Views;

public partial class MainWindow : Window
{
    private readonly LayoutPreferencesStore? preferencesStore;
    private bool closingAfterSave;
    private bool savingPreferences;
    public MainWindow() : this(new LayoutPreferences(), null) { }
    public MainWindow(LayoutPreferences preferences, LayoutPreferencesStore? preferencesStore)
    {
        this.preferencesStore = preferencesStore;
        preferences.Normalize();
        InitializeComponent();
        RecentCoursesSection.IsExpanded = preferences.RecentCoursesExpanded;
        // WorkArea is in WPF logical units and excludes the taskbar. A fixed
        // 1440x900 DIP window can exceed a laptop screen at 125%/150% scaling.
        // Place the entire native frame on the primary display at startup.
        var area = SystemParameters.WorkArea;
        MinWidth = Math.Min(1024, area.Width);
        MinHeight = Math.Min(720, area.Height);
        Width = Math.Clamp(preferences.Width, MinWidth, Math.Max(MinWidth, area.Width - 48));
        Height = Math.Clamp(preferences.Height, MinHeight, Math.Max(MinHeight, area.Height - 48));
        Left = area.Left + (area.Width - Width) / 2;
        Top = area.Top + (area.Height - Height) / 2;
        if (preferences.Maximized) WindowState = WindowState.Maximized;
        Loaded += (_, _) =>
        {
            if (DataContext is MainViewModel vm && ActualWidth < 1180) vm.SidebarOpen = false;
        };
    }
    protected override async void OnClosing(CancelEventArgs e)
    {
        base.OnClosing(e);
        if (e.Cancel || closingAfterSave) return;
        if (savingPreferences) { e.Cancel = true; return; }
        if (preferencesStore == null) { (DataContext as MainViewModel)?.Stop(); return; }
        e.Cancel = true;
        savingPreferences = true;
        IsEnabled = false;
        var bounds = WindowState == WindowState.Normal ? new Rect(Left, Top, Width, Height) : RestoreBounds;
        try
        {
            await preferencesStore.SaveAsync(new LayoutPreferences { Width = bounds.Width, Height = bounds.Height, Maximized = WindowState == WindowState.Maximized, DocumentPaneWidth = (DataContext as MainViewModel)?.DocumentPaneWidth ?? 280, RecentCoursesExpanded = RecentCoursesSection.IsExpanded });
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { System.Diagnostics.Debug.WriteLine("Không lưu được tùy chọn cửa sổ."); }
        finally { (DataContext as MainViewModel)?.Stop(); closingAfterSave = true; Close(); }
    }
    private void WindowKeyDown(object sender, KeyEventArgs e)
    {
        if (DataContext is not MainViewModel vm || !vm.SignedIn) return;
        if (e.Key == Key.F && Keyboard.Modifiers == ModifierKeys.Control)
        {
            if (vm.IsCourses) CoursesPage.FocusSearch(); else if (vm.IsHistory) HistoryPage.FocusSearch(); else { vm.SourceOpen = false; vm.DocumentsOpen = true; WorkspacePage.FocusSearch(); }
            e.Handled = true;
        }
        if (e.Key == Key.Escape && vm.SourceOpen) { vm.SourceOpen = false; e.Handled = true; }
    }
    private void WindowSizeChanged(object sender, SizeChangedEventArgs e)
    {
        if (DataContext is MainViewModel vm && e.NewSize.Width < 1180) vm.SidebarOpen = false;
    }
}
