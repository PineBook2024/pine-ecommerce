<?php

namespace App\Http\Controllers;

use App\Shared\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

class CategoryController extends Controller
{
    public function index(Request $request): array
    {
        $this->authorizeAdmin($request);

        return ['data' => DB::table('categories')->whereNull('deleted_at')->orderBy('sort_order')->orderBy('id')->get()->map(fn ($category) => self::present($category))];
    }

    public static function present(object $category): array
    {
        return ['id' => $category->id, 'name' => $category->name, 'slug' => $category->slug, 'description' => $category->description, 'icon' => $category->icon, 'sort_order' => $category->sort_order, 'active' => (bool) $category->active, 'show_on_home' => (bool) $category->show_on_home, 'image_url' => $category->image_path ? rtrim(config('app.url'), '/').'/api/v1/categories/'.$category->id.'/image?v='.basename($category->image_path, '.jpg') : null];
    }

    public function save(Request $request, ?int $id = null): array
    {
        $this->authorizeAdmin($request);
        if ($id) {
            DB::table('categories')->whereNull('deleted_at')->find($id) ?? abort(404);
        }
        $data = $request->validate(['name' => 'required|string|max:100', 'slug' => ['required', 'string', 'max:100', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/', Rule::unique('categories', 'slug')->ignore($id)], 'description' => 'nullable|string|max:250', 'icon' => 'required|in:book,star,sun,gift,leaf,tag', 'sort_order' => 'required|integer|min:0|max:10000', 'active' => 'required|boolean', 'show_on_home' => 'required|boolean', 'remove_image' => 'sometimes|boolean']);
        $removeImage = $data['remove_image'] ?? false;
        unset($data['remove_image']);
        foreach (['name', 'description'] as $field) {
            if (isset($data[$field])) {
                $data[$field] = trim(strip_tags($data[$field]));
            }
        }
        abort_if($data['name'] === '', 422, 'A category name is required.');
        if ($removeImage) {
            $data['image_path'] = null;
        }
        if ($id) {
            DB::table('categories')->where('id', $id)->update($data);
        } else {
            $id = DB::table('categories')->insertGetId($data);
        }
        Audit::record('catalog.category_saved', 'category:'.$id, ['slug' => $data['slug']]);

        return ['data' => self::present(DB::table('categories')->find($id))];
    }

    public function remove(Request $request, int $id): array
    {
        $this->authorizeAdmin($request);
        DB::table('categories')->whereNull('deleted_at')->find($id) ?? abort(404);
        DB::table('categories')->where('id', $id)->update(['active' => false, 'show_on_home' => false, 'deleted_at' => now()]);
        Audit::record('catalog.category_deleted', 'category:'.$id);

        return ['data' => ['id' => $id]];
    }

    public function uploadImage(Request $request, int $id): array
    {
        $this->authorizeAdmin($request);
        DB::table('categories')->whereNull('deleted_at')->find($id) ?? abort(404);
        $request->validate(['image' => 'required|image|mimes:jpg,jpeg,png,webp|max:5120|dimensions:min_width=100,min_height=100,max_width=4000,max_height=4000']);
        $image = @imagecreatefromstring(file_get_contents($request->file('image')->getRealPath()));
        abort_unless($image, 422, 'The image could not be decoded.');
        $scale = min(1, 600 / max(imagesx($image), imagesy($image)));
        $target = imagecreatetruecolor(max(1, (int) (imagesx($image) * $scale)), max(1, (int) (imagesy($image) * $scale)));
        imagefill($target, 0, 0, imagecolorallocate($target, 255, 255, 255));
        imagecopyresampled($target, $image, 0, 0, 0, 0, imagesx($target), imagesy($target), imagesx($image), imagesy($image));
        ob_start();
        imagejpeg($target, null, 85);
        $bytes = ob_get_clean();
        $path = 'categories/'.$id.'/'.Str::uuid().'.jpg';
        abort_unless(Storage::disk(config('marketplace.private_disk'))->put($path, $bytes, ['visibility' => 'private']), 503);
        DB::table('categories')->where('id', $id)->whereNull('deleted_at')->update(['image_path' => $path]);
        Audit::record('catalog.category_image_updated', 'category:'.$id);

        return ['data' => self::present(DB::table('categories')->find($id))];
    }

    public function image(int $id): StreamedResponse
    {
        $category = DB::table('categories')->where('active', true)->whereNull('deleted_at')->find($id) ?? abort(404);
        abort_unless($category->image_path, 404);

        return Storage::disk(config('marketplace.private_disk'))->response($category->image_path, null, ['Content-Type' => 'image/jpeg', 'Cache-Control' => 'public, max-age=300', 'X-Content-Type-Options' => 'nosniff']);
    }

    public function adminImage(Request $request, int $id): StreamedResponse
    {
        $this->authorizeAdmin($request);
        $category = DB::table('categories')->whereNull('deleted_at')->find($id) ?? abort(404);
        abort_unless($category->image_path, 404);

        return Storage::disk(config('marketplace.private_disk'))->response($category->image_path, null, ['Content-Type' => 'image/jpeg', 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff']);
    }

    private function authorizeAdmin(Request $request): void
    {
        abort_unless($request->user()->hasRole('super_admin'), 403);
    }
}
