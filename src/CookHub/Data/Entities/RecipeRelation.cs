namespace CookHub.Data.Entities;

// A link from a recipe to another of the same owner's recipes, shown as "Related recipes" on its page.
// Links show both ways: relating A to B shows B on A's page and A on B's. Only one row is needed.
public class RecipeRelation
{
    public int RecipeId { get; set; }
    public Recipe? Recipe { get; set; }

    public int RelatedRecipeId { get; set; }
    public Recipe? RelatedRecipe { get; set; }

    // Order the related recipes were added in.
    public int SortOrder { get; set; }
}
