using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CookHub.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddRecipeRelations : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "RecipeRelations",
                columns: table => new
                {
                    RecipeId = table.Column<int>(type: "int", nullable: false),
                    RelatedRecipeId = table.Column<int>(type: "int", nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RecipeRelations", x => new { x.RecipeId, x.RelatedRecipeId });
                    table.ForeignKey(
                        name: "FK_RecipeRelations_Recipes_RecipeId",
                        column: x => x.RecipeId,
                        principalTable: "Recipes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_RecipeRelations_Recipes_RelatedRecipeId",
                        column: x => x.RelatedRecipeId,
                        principalTable: "Recipes",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_RecipeRelations_RelatedRecipeId",
                table: "RecipeRelations",
                column: "RelatedRecipeId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "RecipeRelations");
        }
    }
}
