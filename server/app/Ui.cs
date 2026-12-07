using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Shapes;

namespace Nimbus.Server
{
    // The look from the approved mockup (docs/mockups/nimbus-server-installer.html): a night-sky
    // band with the Nimbus mark, a step rail on the left, a white pane, quiet borders.
    public static class Ui
    {
        public static Color C(string hex) => (Color)ColorConverter.ConvertFromString(hex);
        public static SolidColorBrush B(string hex) { var b = new SolidColorBrush(C(hex)); b.Freeze(); return b; }
        public static readonly SolidColorBrush Ink = B("#0F1A2E"), Muted = B("#5B6780"), Faint = B("#8A95AB"), Line = B("#DFE5F0"),
            Win = B("#F6F8FC"), Rail = B("#EEF2F9"), Accent = B("#3A6FE0"), Ok = B("#1F9D6A"), Warn = B("#C27A12"), Fail = B("#C0392B"),
            InputLine = B("#C9D2E3"), NoteBg = B("#F3F6FB"), LogBg = B("#0F1729"), LogInk = B("#B9C6DD");
        public static readonly FontFamily Display = new FontFamily("Segoe UI Variable Display, Segoe UI"),
            Body = new FontFamily("Segoe UI Variable Text, Segoe UI"), Mono = new FontFamily("Cascadia Mono, Consolas");

        const string StylesXaml = @"
<ResourceDictionary xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' xmlns:x='http://schemas.microsoft.com/winfx/2006/xaml'>
  <Style x:Key='Btn' TargetType='Button'>
    <Setter Property='FontWeight' Value='SemiBold'/><Setter Property='FontSize' Value='13.5'/><Setter Property='Padding' Value='18,8'/>
    <Setter Property='Background' Value='White'/><Setter Property='Foreground' Value='#0F1A2E'/><Setter Property='BorderBrush' Value='#DFE5F0'/>
    <Setter Property='BorderThickness' Value='1'/><Setter Property='Cursor' Value='Hand'/><Setter Property='FocusVisualStyle' Value='{x:Null}'/>
    <Setter Property='Template'><Setter.Value><ControlTemplate TargetType='Button'>
      <Border x:Name='b' CornerRadius='7' Background='{TemplateBinding Background}' BorderBrush='{TemplateBinding BorderBrush}' BorderThickness='{TemplateBinding BorderThickness}' Padding='{TemplateBinding Padding}'>
        <ContentPresenter HorizontalAlignment='Center' VerticalAlignment='Center'/></Border>
      <ControlTemplate.Triggers>
        <Trigger Property='IsMouseOver' Value='True'><Setter TargetName='b' Property='Opacity' Value='0.88'/></Trigger>
        <Trigger Property='IsKeyboardFocused' Value='True'><Setter TargetName='b' Property='BorderBrush' Value='#8FB3FF'/><Setter TargetName='b' Property='BorderThickness' Value='2'/></Trigger>
        <Trigger Property='IsEnabled' Value='False'><Setter TargetName='b' Property='Opacity' Value='0.45'/><Setter Property='Cursor' Value='Arrow'/></Trigger>
      </ControlTemplate.Triggers></ControlTemplate></Setter.Value></Setter>
  </Style>
  <Style x:Key='Primary' TargetType='Button' BasedOn='{StaticResource Btn}'>
    <Setter Property='Background' Value='#3A6FE0'/><Setter Property='BorderBrush' Value='#3A6FE0'/><Setter Property='Foreground' Value='White'/>
  </Style>
  <Style x:Key='Mini' TargetType='Button' BasedOn='{StaticResource Btn}'>
    <Setter Property='FontSize' Value='12'/><Setter Property='Padding' Value='10,5'/>
  </Style>
  <Style x:Key='RailItem' TargetType='Button'>
    <Setter Property='FocusVisualStyle' Value='{x:Null}'/><Setter Property='Cursor' Value='Hand'/><Setter Property='HorizontalContentAlignment' Value='Left'/>
    <Setter Property='Template'><Setter.Value><ControlTemplate TargetType='Button'>
      <Border x:Name='b' CornerRadius='8' Background='{TemplateBinding Background}' Padding='10,8'><ContentPresenter/></Border>
      <ControlTemplate.Triggers><Trigger Property='IsKeyboardFocused' Value='True'><Setter TargetName='b' Property='BorderBrush' Value='#8FB3FF'/><Setter TargetName='b' Property='BorderThickness' Value='2'/></Trigger></ControlTemplate.Triggers>
    </ControlTemplate></Setter.Value></Setter>
  </Style>
  <Style TargetType='TextBox'>
    <Setter Property='FontSize' Value='14'/><Setter Property='Foreground' Value='#0F1A2E'/><Setter Property='Padding' Value='6,5'/>
    <Setter Property='Template'><Setter.Value><ControlTemplate TargetType='TextBox'>
      <Border x:Name='b' CornerRadius='7' Background='White' BorderBrush='#C9D2E3' BorderThickness='1'><ScrollViewer x:Name='PART_ContentHost' Margin='{TemplateBinding Padding}'/></Border>
      <ControlTemplate.Triggers>
        <Trigger Property='IsKeyboardFocused' Value='True'><Setter TargetName='b' Property='BorderBrush' Value='#3A6FE0'/></Trigger>
        <Trigger Property='IsEnabled' Value='False'><Setter TargetName='b' Property='Background' Value='#F3F6FB'/></Trigger>
      </ControlTemplate.Triggers></ControlTemplate></Setter.Value></Setter>
  </Style>
  <Style TargetType='PasswordBox'>
    <Setter Property='FontSize' Value='14'/><Setter Property='Padding' Value='6,5'/>
    <Setter Property='Template'><Setter.Value><ControlTemplate TargetType='PasswordBox'>
      <Border x:Name='b' CornerRadius='7' Background='White' BorderBrush='#C9D2E3' BorderThickness='1'><ScrollViewer x:Name='PART_ContentHost' Margin='{TemplateBinding Padding}'/></Border>
      <ControlTemplate.Triggers><Trigger Property='IsKeyboardFocused' Value='True'><Setter TargetName='b' Property='BorderBrush' Value='#3A6FE0'/></Trigger></ControlTemplate.Triggers>
    </ControlTemplate></Setter.Value></Setter>
  </Style>
  <Style TargetType='CheckBox'><Setter Property='Foreground' Value='#0F1A2E'/><Setter Property='FontSize' Value='13.5'/><Setter Property='VerticalContentAlignment' Value='Top'/></Style>
  <Style TargetType='ToolTip'><Setter Property='FontSize' Value='12'/></Style>
</ResourceDictionary>";

        public static ResourceDictionary Styles() => (ResourceDictionary)XamlReader.Parse(StylesXaml);
        static Style S(string key) => (Style)Application.Current.Resources[key];

        public static TextBlock Text(string s, double size = 14, Brush color = null, FontWeight? weight = null, bool wrap = true, FontFamily font = null)
            => new TextBlock { Text = s ?? "", FontSize = size, Foreground = color ?? Ink, FontWeight = weight ?? FontWeights.Normal,
                TextWrapping = wrap ? TextWrapping.Wrap : TextWrapping.NoWrap, FontFamily = font ?? Body, TextTrimming = wrap ? TextTrimming.None : TextTrimming.CharacterEllipsis };
        public static TextBlock Heading(string s) { var t = Text(s, 22, Ink, FontWeights.SemiBold); t.FontFamily = Display; t.Margin = new Thickness(0, 0, 0, 6); return t; }
        public static TextBlock Lead(string s) { var t = Text(s, 14, Muted); t.Margin = new Thickness(0, 0, 0, 20); t.MaxWidth = 640; t.HorizontalAlignment = HorizontalAlignment.Left; t.LineHeight = 21; return t; }

        public static Button Btn(string text, string style = "Btn", RoutedEventHandler click = null)
        {
            var b = new Button { Content = text, Style = S(style) };
            if (click != null) b.Click += click;
            return b;
        }

        public static Border Chip(string text, string kind)
        {
            var (bg, fg) = kind switch
            {
                "ok" => ("#E3F5EC", "#146C48"), "warn" => ("#FBF0DC", "#8A560B"), "fail" => ("#FBE4E1", "#9B2C1F"),
                "idle" => ("#EEF1F6", "#5B6780"), _ => ("#E7EEFC", "#2A55B6"),
            };
            return new Border { Background = B(bg), CornerRadius = new CornerRadius(99), Padding = new Thickness(10, 3, 10, 3), VerticalAlignment = VerticalAlignment.Center,
                Child = Text(text, 12, B(fg), FontWeights.SemiBold, false) };
        }

        public static Border Card(UIElement child, Thickness? padding = null) =>
            new Border { BorderBrush = Line, BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(10), Padding = padding ?? new Thickness(16, 14, 16, 14), Child = child, Background = Brushes.White };

        // Rows in one rounded box with lines between them (Welcome, Requirements).
        public static Border List(IEnumerable<UIElement> rows)
        {
            var sp = new StackPanel();
            bool first = true;
            foreach (var r in rows)
            {
                sp.Children.Add(new Border { BorderBrush = Line, BorderThickness = new Thickness(0, first ? 0 : 1, 0, 0), Padding = new Thickness(16, 11, 16, 11), Child = r });
                first = false;
            }
            return new Border { BorderBrush = Line, BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(10), Child = sp, ClipToBounds = true };
        }

        public static UIElement Row(string name, string meta, string size = null, string chipKind = null, string chipText = null)
        {
            var g = new Grid();
            g.ColumnDefinitions.Add(new ColumnDefinition());
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            var left = new StackPanel();
            left.Children.Add(Text(name, 14, Ink, FontWeights.SemiBold));
            if (!string.IsNullOrEmpty(meta)) { var m = Text(meta, 12.5, Muted); m.Margin = new Thickness(0, 2, 12, 0); left.Children.Add(m); }
            g.Children.Add(left);
            var right = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
            if (!string.IsNullOrEmpty(size)) { var s = Text(size, 12.5, Muted, null, false, Mono); s.VerticalAlignment = VerticalAlignment.Center; s.Margin = new Thickness(0, 0, chipText != null ? 10 : 0, 0); right.Children.Add(s); }
            if (chipText != null) right.Children.Add(Chip(chipText, chipKind));
            Grid.SetColumn(right, 1);
            g.Children.Add(right);
            return g;
        }

        // Pages are drawn again on every change and reuse their input controls: an element moves to
        // its new place only after it leaves the old one.
        public static T Detach<T>(T e) where T : UIElement
        {
            switch (LogicalTreeHelper.GetParent(e) ?? VisualTreeHelper.GetParent(e))
            {
                case Panel p: p.Children.Remove(e); break;
                case Decorator d: d.Child = null; break;
                case ContentControl c: c.Content = null; break;
                case ContentPresenter cp: cp.Content = null; break;
            }
            return e;
        }
        public static void Add(Panel p, UIElement e) => p.Children.Add(Detach(e));

        public static FrameworkElement Field(string label, UIElement input, string hint = null)
        {
            Detach(input);
            var sp = new StackPanel { Margin = new Thickness(0, 0, 0, 14) };
            sp.Children.Add(new TextBlock { Text = label, FontSize = 12.5, FontWeight = FontWeights.SemiBold, Foreground = Ink, Margin = new Thickness(0, 0, 0, 6), FontFamily = Body });
            sp.Children.Add(input);
            if (hint != null) { var h = Text(hint, 12, Muted); h.Margin = new Thickness(0, 5, 0, 0); sp.Children.Add(h); }
            return sp;
        }

        public static TextBox Input(string value) => new TextBox { Text = value ?? "" };
        public static PasswordBox Secret(string hint = null) => new PasswordBox { ToolTip = hint };

        // Two columns of fields that become one on a narrow window.
        public static Grid Columns(params UIElement[] cells)
        {
            var g = new Grid();
            g.ColumnDefinitions.Add(new ColumnDefinition());
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(20) });
            g.ColumnDefinitions.Add(new ColumnDefinition());
            for (int i = 0; i < cells.Length; i++)
            {
                if (i % 2 == 0) g.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
                Grid.SetRow(cells[i], i / 2); Grid.SetColumn(cells[i], i % 2 == 0 ? 0 : 2);
                g.Children.Add(Detach(cells[i]));
            }
            return g;
        }

        public static FrameworkElement Group(string title, UIElement right = null)
        {
            var g = new Grid();
            g.ColumnDefinitions.Add(new ColumnDefinition());
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            var t = Text(title, 14, Ink, FontWeights.SemiBold); t.FontFamily = Display; t.VerticalAlignment = VerticalAlignment.Bottom;
            g.Children.Add(t);
            if (right != null) { Grid.SetColumn(right, 1); g.Children.Add(right); }
            return new Border { BorderBrush = Line, BorderThickness = new Thickness(0, 0, 0, 1), Padding = new Thickness(0, 0, 0, 6), Margin = new Thickness(0, 8, 0, 14), Child = g };
        }

        // A segmented choice (the mockup's selects and the Azure sign-in switch).
        public sealed class Seg
        {
            public readonly Border View;
            readonly List<Button> buttons = new List<Button>();
            public int Selected { get; private set; }
            public event Action<int> Changed;
            public Seg(string[] options, int selected)
            {
                var sp = new StackPanel { Orientation = Orientation.Horizontal };
                for (int i = 0; i < options.Length; i++)
                {
                    int k = i;
                    var b = new Button { Content = options[i], Style = S("Btn"), BorderThickness = new Thickness(i == 0 ? 0 : 1, 0, 0, 0), Padding = new Thickness(12, 7, 12, 7), FontWeight = FontWeights.Normal, FontSize = 13 };
                    b.Click += (s, e) => Select(k);
                    buttons.Add(b); sp.Children.Add(b);
                }
                View = new Border { BorderBrush = InputLine, BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(7), Child = sp, HorizontalAlignment = HorizontalAlignment.Left, ClipToBounds = true };
                Select(selected, false);
            }
            public void Select(int k, bool raise = true)
            {
                Selected = k;
                for (int i = 0; i < buttons.Count; i++)
                {
                    buttons[i].Background = i == k ? B("#E7EEFC") : Brushes.White;
                    buttons[i].Foreground = i == k ? B("#1F4BA8") : Ink;
                    buttons[i].FontWeight = i == k ? FontWeights.SemiBold : FontWeights.Normal;
                }
                if (raise) Changed?.Invoke(k);
            }
        }

        public static CheckBox Check(string title, string small, bool on, bool enabled = true)
        {
            var sp = new StackPanel { Margin = new Thickness(6, -2, 0, 0) };
            sp.Children.Add(Text(title, 13.5));
            if (small != null) { var t = Text(small, 12, Muted); t.Margin = new Thickness(0, 2, 0, 0); sp.Children.Add(t); }
            return new CheckBox { Content = sp, IsChecked = on, IsEnabled = enabled, Margin = new Thickness(0, 0, 0, 12) };
        }

        public static Border Note(string s)
        {
            var t = Text(s, 12.5, Muted); t.LineHeight = 19;
            return new Border { Background = NoteBg, BorderBrush = Line, BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(8), Padding = new Thickness(12, 10, 12, 10), Margin = new Thickness(0, 14, 0, 0), Child = t };
        }

        public static TextBox Log(double height)
        {
            return new TextBox { IsReadOnly = true, Background = LogBg, Foreground = LogInk, FontFamily = Mono, FontSize = 12, Height = height, TextWrapping = TextWrapping.NoWrap,
                VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = ScrollBarVisibility.Auto, BorderThickness = new Thickness(0),
                Template = (ControlTemplate)XamlReader.Parse("<ControlTemplate TargetType='TextBox' xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation'><Border CornerRadius='8' Background='{TemplateBinding Background}' Padding='12,8'><ScrollViewer x:Name='PART_ContentHost' xmlns:x='http://schemas.microsoft.com/winfx/2006/xaml'/></Border></ControlTemplate>") };
        }

        // Task row icons: done (green tick), now (spinning ring), wait (grey ring), skip, fail.
        public static FrameworkElement TaskIcon(string state)
        {
            var g = new Grid { Width = 18, Height = 18, VerticalAlignment = VerticalAlignment.Center };
            switch (state)
            {
                case "done":
                case "skip":
                    g.Children.Add(new Ellipse { Fill = state == "done" ? Ok : B("#B8C3D6") });
                    g.Children.Add(new Path { Data = Geometry.Parse("M5,9.5 L8,12.5 L13.5,6"), Stroke = Brushes.White, StrokeThickness = 2, StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round });
                    break;
                case "fail":
                    g.Children.Add(new Ellipse { Fill = Fail });
                    g.Children.Add(new Path { Data = Geometry.Parse("M6,6 L12,12 M12,6 L6,12"), Stroke = Brushes.White, StrokeThickness = 2, StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round });
                    break;
                case "now":
                    g.Children.Add(new Ellipse { Stroke = B("#E1E7F2"), StrokeThickness = 2 });
                    var arc = new Path { Data = Geometry.Parse("M9,1 A8,8 0 0 1 17,9"), Stroke = Accent, StrokeThickness = 2, StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round,
                        RenderTransformOrigin = new Point(0.5, 0.5), RenderTransform = new RotateTransform() };
                    arc.Loaded += (s, e) =>
                    {
                        if (SystemParameters.ClientAreaAnimation)
                            ((RotateTransform)arc.RenderTransform).BeginAnimation(RotateTransform.AngleProperty, new DoubleAnimation(0, 360, TimeSpan.FromSeconds(1)) { RepeatBehavior = RepeatBehavior.Forever });
                    };
                    g.Children.Add(arc);
                    break;
                default:
                    g.Children.Add(new Ellipse { Stroke = B("#C3CDDD"), StrokeThickness = 1.5 });
                    break;
            }
            return g;
        }

        public static Path Cloud(double size, Brush stroke, double thickness = 2)
        {
            return new Path { Data = Geometry.Parse("M14,34 h21 a8,8 0 0 0 0.9,-15.95 A11,11 0 0 0 14.6,20.5 A7,7 0 0 0 14,34 Z"), Stroke = stroke, StrokeThickness = thickness,
                Width = size, Height = size, Stretch = Stretch.Uniform };
        }

        // The night-sky band: seeded stars (denser towards the top), the cloud mark and NIMBUS.
        public static Grid Band(string subtitle, out TextBlock sub)
        {
            var g = new Grid { Height = 92, ClipToBounds = true };
            g.Background = new LinearGradientBrush(C("#050B1D"), C("#12295A"), 90);
            var stars = new Canvas { IsHitTestVisible = false };
            g.Children.Add(stars);
            g.SizeChanged += (s, e) =>
            {
                stars.Children.Clear();
                int seed = 7;
                Func<double> rnd = () => { seed = (int)((seed * 16807L) % 2147483647); return (seed - 1) / 2147483646.0; };
                double w = e.NewSize.Width, h = e.NewSize.Height;
                for (int i = 0; i < w * h / 900; i++)
                {
                    double y = Math.Pow(rnd(), 1.4) * h, a = (1 - y / h) * 0.8 * rnd() + 0.1, x = rnd() * w, r = rnd() < 0.06 ? 1.2 : 0.7;
                    var dot = new Ellipse { Width = r * 2, Height = r * 2, Fill = new SolidColorBrush(Color.FromArgb((byte)(a * 255), 220, 232, 255)) };
                    Canvas.SetLeft(dot, x - r); Canvas.SetTop(dot, y - r); stars.Children.Add(dot);
                }
            };
            var mark = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(28, 0, 0, 0) };
            var grad = new LinearGradientBrush(C("#86CBFF"), C("#B7A8FF"), 45);
            mark.Children.Add(Cloud(34, grad));
            var word = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(14, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center };
            foreach (var ch in "NIMBUS") word.Children.Add(new TextBlock { Text = ch.ToString(), FontFamily = Display, FontWeight = FontWeights.Light, FontSize = 22, Foreground = B("#EEF4FF"), Margin = new Thickness(0, 0, 9, 0) });
            mark.Children.Add(word);
            g.Children.Add(mark);
            sub = new TextBlock { Text = subtitle.ToUpperInvariant(), Foreground = B("#A9BBDC"), FontSize = 12, FontFamily = Body, HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(0, 0, 28, 0) };
            g.Children.Add(sub);
            return g;
        }

        public static Button RailItem(int number, string text, string state, RoutedEventHandler click = null)
        {
            var dot = new Border { Width = 20, Height = 20, CornerRadius = new CornerRadius(10), BorderThickness = new Thickness(1.5), Margin = new Thickness(0, 0, 10, 0),
                BorderBrush = state == "done" ? Ok : state == "now" ? Accent : B("#B8C3D6"), Background = state == "done" ? Ok : Brushes.Transparent };
            dot.Child = state == "done"
                ? (UIElement)new Path { Data = Geometry.Parse("M4.5,9.5 L7.5,12.5 L13,6.5"), Stroke = Brushes.White, StrokeThickness = 1.8, Margin = new Thickness(-1, -1, 0, 0) }
                : new TextBlock { Text = number.ToString(), FontSize = 11, Foreground = state == "now" ? Accent : Muted, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
            var sp = new StackPanel { Orientation = Orientation.Horizontal };
            sp.Children.Add(dot);
            sp.Children.Add(new TextBlock { Text = text, FontSize = 13.5, FontFamily = Body, VerticalAlignment = VerticalAlignment.Center,
                Foreground = state == "wait" ? Muted : Ink, FontWeight = state == "now" ? FontWeights.SemiBold : FontWeights.Normal });
            var b = new Button { Content = sp, Style = S("RailItem"), Background = state == "now" ? Brushes.White : Brushes.Transparent, Margin = new Thickness(0, 0, 0, 2) };
            if (click != null) b.Click += click;
            return b;
        }

        // The window body shared by Setup, the console and Uninstall: band, rail, pane, actions.
        public sealed class Frame
        {
            public readonly Grid Root = new Grid();
            public readonly StackPanel RailItems = new StackPanel();
            public readonly TextBlock RailFoot;
            public readonly ContentControl Pane = new ContentControl();
            public readonly StackPanel Actions = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right };
            public readonly StackPanel ActionsLeft = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Left };
            public readonly TextBlock BandSub;
            public readonly ScrollViewer Scroll;

            public Frame(string subtitle, string foot, double railWidth = 220)
            {
                Root.Background = Win;
                Root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
                Root.RowDefinitions.Add(new RowDefinition());
                Root.Children.Add(Band(subtitle, out BandSub));
                var body = new Grid();
                Grid.SetRow(body, 1);
                body.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(railWidth) });
                body.ColumnDefinitions.Add(new ColumnDefinition());
                var rail = new DockPanel { Background = Rail };
                RailFoot = Text(foot, 11.5, Faint); RailFoot.Margin = new Thickness(10); RailFoot.LineHeight = 17;
                DockPanel.SetDock(RailFoot, Dock.Bottom);
                rail.Children.Add(RailFoot);
                RailItems.Margin = new Thickness(12, 18, 12, 0);
                rail.Children.Add(RailItems);
                body.Children.Add(new Border { Child = rail, BorderBrush = Line, BorderThickness = new Thickness(0, 0, 1, 0) });
                var pane = new DockPanel { Background = Brushes.White };
                Grid.SetColumn(pane, 1);
                var actions = new Grid { Margin = new Thickness(30, 0, 30, 0) };
                actions.Children.Add(ActionsLeft); actions.Children.Add(Actions);
                var actionsBar = new Border { BorderBrush = Line, BorderThickness = new Thickness(0, 1, 0, 0), Padding = new Thickness(0, 14, 0, 16), Child = actions };
                DockPanel.SetDock(actionsBar, Dock.Bottom);
                pane.Children.Add(actionsBar);
                Scroll = new ScrollViewer { VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Content = new Border { Padding = new Thickness(30, 26, 30, 22), Child = Pane } };
                pane.Children.Add(Scroll);
                body.Children.Add(pane);
                Root.Children.Add(body);
            }

            public void SetActions(params Button[] right) { Actions.Children.Clear(); foreach (var b in right) { b.Margin = new Thickness(10, 0, 0, 0); Actions.Children.Add(b); } }
        }

        public static Window MakeWindow(string title, Frame f, double width = 1060, double height = 720)
        {
            return new Window { Title = title, Content = f.Root, Width = width, Height = height, MinWidth = 860, MinHeight = 600, WindowStartupLocation = WindowStartupLocation.CenterScreen,
                FontFamily = Body, Background = Win, UseLayoutRounding = true, SnapsToDevicePixels = true };
        }

        public static string Size(long bytes) => bytes >= 1L << 30 ? (bytes / (double)(1L << 30)).ToString("0.0") + " GB" : bytes >= 1L << 20 ? (bytes >> 20) + " MB" : (bytes >> 10) + " KB";
        public static string Day(string iso) => DateTime.TryParse(iso, null, System.Globalization.DateTimeStyles.RoundtripKind, out var t) ? t.ToLocalTime().ToString("MMM d, yyyy") : "";
        public static string When(string iso)
        {
            if (!DateTime.TryParse(iso, null, System.Globalization.DateTimeStyles.RoundtripKind, out var t)) return "";
            t = t.ToLocalTime();
            return t.Date == DateTime.Today ? "today " + t.ToString("HH:mm") : t.ToString("MMM d, HH:mm");
        }
    }
}
