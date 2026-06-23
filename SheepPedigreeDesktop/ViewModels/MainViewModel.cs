using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Microsoft.EntityFrameworkCore;
using SheepPedigreeDesktop.Models;
using System.Collections.ObjectModel;
using System.Windows.Input;

namespace SheepPedigreeDesktop.ViewModels
{
    public partial class MainViewModel : ObservableRecipient
    {
        private readonly AppDbContext _context;

        public ObservableCollection<Sheep> SheepList { get; }
        public Sheep? SelectedSheep { get; set; }

        [ObservableProperty]
        private string _searchText = string.Empty;

        [ObservableProperty]
        private string _status = "Ready";

        public MainViewModel()
        {
            _context = new AppDbContext();
            SheepList = new ObservableCollection<Sheep>();
            LoadSheep();
        }

        partial void OnSearchTextChanged(string value)
        {
            FilterSheep();
        }

        [RelayCommand]
        private async Task LoadSheep()
        {
            Status = "Loading...";
            try
            {
                // Ensure database is created
                await _context.Database.EnsureCreatedAsync();
                
                var sheep = await _context.Sheep
                    .OrderBy(s => s.TagNumber)
                    .ToListAsync();
                    
                SheepList.Clear();
                foreach (var s in sheep)
                    SheepList.Add(s);
                    
                Status = $"Loaded {SheepList.Count} sheep";
            }
            catch (Exception ex)
            {
                Status = $"Error: {ex.Message}";
            }
        }

        [RelayCommand]
        private async Task AddSheep()
        {
            var newSheep = new Sheep
            {
                TagNumber = $"{DateTime.Now:yyyyMMdd}-{SheepList.Count + 1:0000}",
                Sex = 'M',
                Status = "Live"
            };
            
            await _context.Sheep.AddAsync(newSheep);
            await _context.SaveChangesAsync();
            
            SheepList.Add(newSheep);
            Status = "Sheep added successfully";
        }

        [RelayCommand]
        private async Task DeleteSelectedSheep()
        {
            if (SelectedSheep == null) return;
            
            try
            {
                _context.Sheep.Remove(SelectedSheep);
                await _context.SaveChangesAsync();
                SheepList.Remove(SelectedSheep);
                SelectedSheep = null;
                Status = "Sheep deleted successfully";
            }
            catch (Exception ex)
            {
                Status = $"Error: {ex.Message}";
            }
        }

        private void FilterSheep()
        {
            if (string.IsNullOrWhiteSpace(SearchText))
            {
                LoadSheepCommand.Execute(null);
                return;
            }

            var filtered = SheepList.Where(s =>
                s.TagNumber.Contains(SearchText, System.StringComparison.OrdinalIgnoreCase) ||
                (s.Name != null && s.Name.Contains(SearchText, System.StringComparison.OrdinalIgnoreCase)) ||
                s.Breed.Contains(SearchText, System.StringComparison.OrdinalIgnoreCase)
            ).ToList();

            // Note: In a real app, you'd replace the collection items or use a different approach
            // For now, just show status
            Status = $"Found {filtered.Count} matching sheep";
        }
    }
}