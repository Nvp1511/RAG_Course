namespace DocumentQA.ViewModels;

public sealed class CreateCourseViewModel : ObservableObject
{
    private string name = "", description = "";
    public string Name { get => name; set { Set(ref name, value); Raise(nameof(Validation)); } }
    public string Description { get => description; set => Set(ref description, value); }
    public string Validation => string.IsNullOrWhiteSpace(Name) ? "Nhập tên môn học để tiếp tục." : "";
    public RelayCommand AcceptCommand { get; }
    public CreateCourseViewModel(Action accept) => AcceptCommand = new(_ => accept(), _ => !string.IsNullOrWhiteSpace(Name) && Name.Trim().Length <= 120);
}
