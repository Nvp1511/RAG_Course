using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Media;

namespace DocumentQA.Views;

// Deliberately limited formatter: text, paragraphs, bullets and bold. No HTML, URLs or commands.
public sealed class MarkdownText : RichTextBox
{
    public static readonly DependencyProperty MarkdownProperty = DependencyProperty.Register(nameof(Markdown), typeof(string), typeof(MarkdownText), new PropertyMetadata("", Changed));
    public string Markdown { get => (string)GetValue(MarkdownProperty); set => SetValue(MarkdownProperty, value); }
    public MarkdownText()
    {
        IsReadOnly = true; IsDocumentEnabled = false; BorderThickness = new(0); Background = Brushes.Transparent;
        Padding = new(0); FontFamily = new("Segoe UI"); FontSize = 14;
        HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled; VerticalScrollBarVisibility = ScrollBarVisibility.Disabled;
    }
    private static void Changed(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        var view = (MarkdownText)d;
        var doc = new FlowDocument { PagePadding = new(0), FontFamily = new("Segoe UI"), FontSize = 14, LineHeight = 23 };
        foreach (var line in ((string?)e.NewValue ?? "").Replace("\r", "").Split('\n'))
        {
            if (line.Length == 0) continue;
            var p = new Paragraph { Margin = new(0, 0, 0, 10) };
            var text = line.StartsWith("- ") ? "• " + line[2..] : line;
            var parts = text.Split("**");
            for (int i = 0; i < parts.Length; i++)
                if (i % 2 == 1 && i < parts.Length - 1) p.Inlines.Add(new Bold(new Run(parts[i]))); else p.Inlines.Add(new Run(parts[i]));
            doc.Blocks.Add(p);
        }
        view.Document = doc;
    }
}
