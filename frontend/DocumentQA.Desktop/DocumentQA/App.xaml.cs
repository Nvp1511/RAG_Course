using System.Windows;
using DocumentQA.Services;
using DocumentQA.ViewModels;
using DocumentQA.Views;

namespace DocumentQA;

public partial class App : Application
{
    private System.Threading.Mutex? instance;
    protected override async void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        instance = new(true, "Local\\DocumentQA-" + Environment.UserName, out var created);
        if (!created) { MessageBox.Show("Document Q&A đang mở. Chuyển về cửa sổ ứng dụng hiện tại.", "Document Q&A"); Shutdown(); return; }
        try
        {
            var settings = AppSettings.Load();
            var services = new DemoServices(new DemoStore(), settings);
            var preferencesStore = new LayoutPreferencesStore();
            var preferences = await preferencesStore.LoadAsync();
            var window = new MainWindow(preferences, preferencesStore) { DataContext = new MainViewModel(new TestAuthService(), services, services, services, new WindowsDesktopService(settings)) { DocumentPaneWidth = preferences.DocumentPaneWidth } };
            MainWindow = window;
            window.Show();
        }
        catch (Exception ex)
        {
            MessageBox.Show("Không khởi động được ứng dụng.\n\n" + ex.Message, "Document Q&A", MessageBoxButton.OK, MessageBoxImage.Error);
            Shutdown(1);
        }
    }
    protected override void OnExit(ExitEventArgs e) { instance?.Dispose(); base.OnExit(e); }
}
