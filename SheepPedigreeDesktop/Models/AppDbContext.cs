using Microsoft.EntityFrameworkCore;
using SheepPedigreeDesktop.Models;

namespace SheepPedigreeDesktop.Models
{
    public class AppDbContext : DbContext
    {
        public DbSet<Sheep> Sheep { get; set; }

        public string DbPath { get; }

        public AppDbContext()
        {
            var folder = Environment.SpecialFolder.LocalApplicationData;
            var path = Environment.GetFolderPath(folder);
            DbPath = System.IO.Path.Join(path, "sheep_db.db");
        }

        // The following config ensures SQLite connection options
        protected override void OnConfiguring(DbContextOptionsBuilder options)
        {
            options.UseSqlite($"Data Source={DbPath}");
            // For debugging, you can enable logging:
            // options.LogTo(Console.WriteLine, LogLevel.Information);
        }

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);
            modelBuilder.Entity<Sheep>()
                .HasOne(s => s.Sire)
                .WithMany()
                .HasForeignKey(s => s.SireId)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<Sheep>()
                .HasOne(s => s.Dam)
                .WithMany()
                .HasForeignKey(s => s.DamId)
                .OnDelete(DeleteBehavior.Restrict);
        }
    }
}