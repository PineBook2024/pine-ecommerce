<?php

namespace Tests\Feature;

use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CategoryManagementTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        Storage::fake('local');
    }

    private function admin(): User
    {
        $user = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $user->assignRole('super_admin');
        Sanctum::actingAs($user, ['mfa']);

        return $user;
    }

    private function payload(array $overrides = []): array
    {
        return [...['name' => 'Poetry', 'slug' => 'poetry', 'description' => 'Words for your next chapter', 'icon' => 'leaf', 'sort_order' => 8, 'active' => true, 'show_on_home' => true], ...$overrides];
    }

    public function test_super_admin_can_manage_the_shared_category_list(): void
    {
        $this->admin();
        $id = $this->postJson('/api/v1/admin/categories', $this->payload())->assertOk()->json('data.id');
        $this->getJson('/api/v1/admin/categories')->assertOk()->assertJsonFragment(['id' => $id, 'name' => 'Poetry']);
        $this->getJson('/api/v1/categories?home=1')->assertOk()->assertJsonFragment(['slug' => 'poetry']);
        $this->patchJson('/api/v1/admin/categories/'.$id, $this->payload(['name' => 'Poems', 'show_on_home' => false]))->assertOk()->assertJsonPath('data.name', 'Poems');
        $this->getJson('/api/v1/categories?home=1')->assertOk()->assertJsonMissing(['slug' => 'poetry']);
        $this->getJson('/api/v1/categories')->assertOk()->assertJsonFragment(['slug' => 'poetry']);
        $this->patchJson('/api/v1/admin/categories/'.$id, $this->payload(['active' => false]))->assertOk();
        $this->getJson('/api/v1/categories')->assertOk()->assertJsonMissing(['slug' => 'poetry']);
        $this->deleteJson('/api/v1/admin/categories/'.$id)->assertOk();
        $this->getJson('/api/v1/admin/categories')->assertOk()->assertJsonMissing(['slug' => 'poetry']);
        $this->assertDatabaseHas('categories', ['id' => $id, 'active' => false]);
    }

    public function test_seller_dropdown_uses_admin_categories_and_deleted_assignments_are_preserved(): void
    {
        $admin = $this->admin();
        $id = $this->postJson('/api/v1/admin/categories', $this->payload())->assertOk()->json('data.id');
        $owner = User::factory()->create();
        $owner->assignRole('customer');
        $sellerId = DB::table('sellers')->insertGetId(['owner_user_id' => $owner->id, 'display_name' => 'Test Press', 'country' => 'US', 'status' => 'approved']);
        DB::table('seller_members')->insert(['seller_id' => $sellerId, 'user_id' => $owner->id, 'role' => 'owner', 'member_role' => 'owner', 'membership_status' => 'active']);
        Sanctum::actingAs($owner, ['customer']);
        $this->getJson('/api/v1/seller/catalog-options')->assertOk()->assertJsonFragment(['id' => $id, 'name' => 'Poetry']);
        $book = $this->postJson('/api/v1/seller/books', ['title' => 'Poetry Book', 'author' => 'Reader', 'synopsis' => 'A collection of poems.', 'category_ids' => [$id]])->assertOk()->json('data');
        DB::table('book_categories')->insert(['book_id' => $book['book_id'], 'category_id' => $id]);
        $this->assertContains($id, $book['category_ids']);
        Sanctum::actingAs($admin, ['mfa']);
        $this->deleteJson('/api/v1/admin/categories/'.$id)->assertOk();
        $this->assertDatabaseHas('book_categories', ['book_id' => $book['book_id'], 'category_id' => $id]);
        Sanctum::actingAs($owner, ['customer']);
        $this->getJson('/api/v1/seller/catalog-options')->assertOk()->assertJsonMissing(['id' => $id, 'name' => 'Poetry']);
        $this->patchJson('/api/v1/seller/books/'.$book['id'], ['version' => $book['version'], 'category_ids' => [$id]])->assertUnprocessable();
    }

    public function test_category_management_requires_super_admin_and_mfa_and_valid_unique_slugs(): void
    {
        $editor = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $editor->assignRole('content_editor');
        Sanctum::actingAs($editor, ['mfa']);
        $this->getJson('/api/v1/admin/categories')->assertForbidden();
        $this->postJson('/api/v1/admin/categories', $this->payload())->assertForbidden();
        $admin = $this->admin();
        Sanctum::actingAs($admin, []);
        $this->getJson('/api/v1/admin/categories')->assertForbidden();
        Sanctum::actingAs($admin, ['mfa']);
        $this->postJson('/api/v1/admin/categories', $this->payload(['slug' => '../invalid']))->assertUnprocessable();
        $this->postJson('/api/v1/admin/categories', $this->payload())->assertOk();
        $this->postJson('/api/v1/admin/categories', $this->payload())->assertUnprocessable();
    }

    public function test_uploaded_category_image_is_shared_and_hidden_when_category_is_deleted(): void
    {
        $this->admin();
        $id = $this->postJson('/api/v1/admin/categories', $this->payload())->assertOk()->json('data.id');
        $result = $this->post('/api/v1/admin/categories/'.$id.'/image', ['image' => UploadedFile::fake()->image('poetry.png', 400, 300)], ['Accept' => 'application/json'])->assertOk();
        $this->assertNotNull($result->json('data.image_url'));
        $this->assertStringNotContainsString('image_path', $result->getContent());
        $this->get('/api/v1/categories/'.$id.'/image')->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        $this->post('/api/v1/admin/categories/'.$id.'/image', ['image' => UploadedFile::fake()->createWithContent('bad.png', '<html>bad</html>')], ['Accept' => 'application/json'])->assertUnprocessable();
        $this->deleteJson('/api/v1/admin/categories/'.$id)->assertOk();
        $this->get('/api/v1/categories/'.$id.'/image')->assertNotFound();
    }
}
