<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class DemoSeeder extends Seeder
{
    public function run(): void
    {
        abort_unless(app()->environment(['local', 'testing']), 403, 'Demo seeding is restricted to development.');
        $password = env('DEMO_PASSWORD');
        if (! $password || strlen($password) < 12) {
            throw new \RuntimeException('Set DEMO_PASSWORD (12+ characters) before demo seeding.');
        }
        $this->call(RoleSeeder::class);
        foreach (['reader' => 'customer', 'author-one' => 'seller', 'author-two' => 'seller', 'admin' => 'super_admin'] as $name => $role) {
            $user = User::firstOrCreate(['email' => $name.'@example.test'], ['name' => Str::headline($name), 'password' => $password]);
            $user->forceFill(['email_verified_at' => now()])->save();
            $user->assignRole($role);
            if ($role === 'super_admin' && env('DEMO_ADMIN_TOTP_SECRET')) {
                $user->forceFill(['two_factor_secret' => env('DEMO_ADMIN_TOTP_SECRET'), 'two_factor_confirmed_at' => now()])->save();
            }
            if ($role === 'seller') {
                if (DB::table('sellers')->where('owner_user_id', $user->id)->exists()) {
                    continue;
                }
                $seller = DB::table('sellers')->insertGetId(['owner_user_id' => $user->id, 'display_name' => Str::headline($name), 'seller_type' => 'author', 'country' => 'US', 'status' => 'approved', 'approved_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
                DB::table('seller_members')->insert(['seller_id' => $seller, 'user_id' => $user->id, 'role' => 'owner', 'created_at' => now(), 'updated_at' => now()]);
                $titles = $name === 'author-one' ? ['The Quiet Atlas', 'Letters from the Coast', 'A Garden of Small Things'] : ['Beyond the Blue Hour', 'The Art of Beginning Again', 'Notes from the Wild'];
                foreach ($titles as $index => $title) {
                    $book = DB::table('books')->insertGetId(['slug' => Str::slug($title), 'title' => $title, 'synopsis' => 'DEMONSTRATION CATALOG — This synthetic title exists to test the marketplace. Discover an independent voice through a reflective journey about curiosity, connection and finding a new perspective. No commercial rights or provider approval are represented by this development fixture.', 'status' => 'published', 'language' => 'en', 'created_at' => now(), 'updated_at' => now()]);
                    $author = DB::table('authors')->insertGetId(['name' => Str::headline($name), 'slug' => $name.'-'.$index, 'bio' => 'Demonstration author profile.', 'created_at' => now(), 'updated_at' => now()]);
                    DB::table('book_contributors')->insert(['book_id' => $book, 'author_id' => $author, 'contributor_role' => 'author', 'sort_order' => 0]);
                    $listing = DB::table('seller_listings')->insertGetId(['seller_id' => $seller, 'book_id' => $book, 'status' => 'approved', 'approved_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
                    $edition = DB::table('editions')->insertGetId(['book_id' => $book, 'edition_format' => 'pdf', 'status' => 'published', 'created_at' => now(), 'updated_at' => now()]);
                    $sku = DB::table('skus')->insertGetId(['listing_id' => $listing, 'edition_id' => $edition, 'sku_code' => 'DEMO-'.$book, 'fulfillment_method' => 'digital', 'active' => true, 'price_version' => 0, 'created_at' => now(), 'updated_at' => now()]);
                    foreach (['USD' => '12.50', 'CAD' => '16.00'] as $currency => $amount) {
                        DB::table('edition_prices')->insert(['sku_id' => $sku, 'currency' => $currency, 'amount' => $amount, 'active' => true, 'effective_from' => now(), 'created_at' => now(), 'updated_at' => now()]);
                    }
                    $content = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF";
                    $key = 'demo/'.$edition.'/master.pdf';
                    Storage::disk(config('marketplace.private_disk'))->put($key, $content);
                    DB::table('edition_files')->insert(['edition_id' => $edition, 'file_role' => 'master', 'private_storage_key' => $key, 'version' => 1, 'hash' => hash('sha256', $content), 'mime' => 'application/pdf', 'size' => strlen($content), 'scanning_status' => 'clean', 'created_at' => now(), 'updated_at' => now()]);
                    foreach (['US', 'CA'] as $country) {
                        DB::table('rights_grants')->insert(['seller_listing_id' => $listing, 'edition_id' => $edition, 'territory' => $country, 'format_right' => 'pdf', 'valid_from' => today(), 'evidence_key' => 'demo-fixture-not-commercial-rights', 'created_at' => now(), 'updated_at' => now()]);
                    }
                }
            }
        }
        foreach (['fiction' => 'Fiction', 'nonfiction' => 'Nonfiction', 'poetry' => 'Poetry', 'business' => 'Business', 'children' => 'Children'] as $slug => $name) {
            DB::table('categories')->insertOrIgnore(['slug' => $slug, 'name' => $name]);
        }
        $category = DB::table('categories')->where('slug', 'fiction')->value('id');
        foreach (DB::table('books')->where('slug', 'the-quiet-atlas')->get() as $book) {
            DB::table('book_categories')->insertOrIgnore(['book_id' => $book->id, 'category_id' => $category]);
        }
        DB::table('cms_pages')->insertOrIgnore(['slug' => 'demo-record-dialog', 'title' => 'Record dialog fixture', 'content' => 'A draft page for browser acceptance testing.', 'status' => 'draft', 'created_at' => now(), 'updated_at' => now()]);
    }
}
