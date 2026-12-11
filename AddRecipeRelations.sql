BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211170149_AddRecipeRelations'
)
BEGIN
    CREATE TABLE [RecipeRelations] (
        [RecipeId] int NOT NULL,
        [RelatedRecipeId] int NOT NULL,
        [SortOrder] int NOT NULL,
        CONSTRAINT [PK_RecipeRelations] PRIMARY KEY ([RecipeId], [RelatedRecipeId]),
        CONSTRAINT [FK_RecipeRelations_Recipes_RecipeId] FOREIGN KEY ([RecipeId]) REFERENCES [Recipes] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_RecipeRelations_Recipes_RelatedRecipeId] FOREIGN KEY ([RelatedRecipeId]) REFERENCES [Recipes] ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211170149_AddRecipeRelations'
)
BEGIN
    CREATE INDEX [IX_RecipeRelations_RelatedRecipeId] ON [RecipeRelations] ([RelatedRecipeId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261211170149_AddRecipeRelations'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261211170149_AddRecipeRelations', N'10.0.14');
END;

COMMIT;
GO

