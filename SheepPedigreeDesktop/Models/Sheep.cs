using CommunityToolkit.Mvvm.ComponentModel;
using System.ComponentModel.DataAnnotations;

namespace SheepPedigreeDesktop.Models
{
    public partial class Sheep : ObservableObject
    {
        public int Id { get; set; }

        [Required]
        public string TagNumber { get; set; } = string.Empty;

        public string? Name { get; set; }

        public string Breed { get; set; } = string.Empty;

        public DateTime? DateOfBirth { get; set; }

        public char Sex { get; set; } // 'M' or 'F'

        public string? Status { get; set; } // Live, Sold, Dead, etc.

        public string? Notes { get; set; }

        // Pedigree
        public int? SireId { get; set; }
        public string? SireTagNumber { get; set; }

        public int? DamId { get; set; }
        public string? DamTagNumber { get; set; }

        // Relationships
        public Sheep? Sire { get; set; }
        public Sheep? Dam { get; set; }

        // Additional Info
        public double? Weight { get; set; }
        public string? Color { get; set; }
        public string? RamEweClassification { get; set; } // Ram, Ewe, Wether, etc.

        public bool IsMale => Sex == 'M';
        public bool IsFemale => Sex == 'F';
    }
}