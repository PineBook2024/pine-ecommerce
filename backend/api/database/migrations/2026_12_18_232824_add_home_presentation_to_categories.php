<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('categories', function (Blueprint $table) {
            $table->string('description', 250)->nullable();
            $table->string('icon', 30)->default('book');
            $table->string('image_path')->nullable();
            $table->boolean('show_on_home')->default(false);
            $table->timestamp('deleted_at')->nullable();
        });
        $defaults = [
            ['books', 'Books', 'Stories to get lost in', 'book'],
            ['bestsellers', 'Bestsellers', 'Your next favorite read', 'star'],
            ['children', 'Kids', 'Big adventures for little readers', 'sun'],
            ['gifts', 'Gifts', 'Thoughtful finds for book lovers', 'gift'],
            ['stationery', 'Stationery', 'Ideas begin with a page', 'book'],
            ['lifestyle', 'Lifestyle', 'A little everyday inspiration', 'leaf'],
            ['sale', 'Sale', 'Find your next great read', 'tag'],
        ];
        foreach ($defaults as $index => [$slug, $name, $description, $icon]) {
            if (DB::table('categories')->where('slug', $slug)->exists()) {
                DB::table('categories')->where('slug', $slug)->update(['name' => $name, 'description' => $description, 'icon' => $icon, 'show_on_home' => true, 'sort_order' => $index]);
            } else {
                DB::table('categories')->insert(['slug' => $slug, 'name' => $name, 'description' => $description, 'icon' => $icon, 'show_on_home' => true, 'active' => true, 'sort_order' => $index]);
            }
        }
    }

    public function down(): void
    {
        Schema::table('categories', fn (Blueprint $table) => $table->dropColumn(['description', 'icon', 'image_path', 'show_on_home', 'deleted_at']));
    }
};
