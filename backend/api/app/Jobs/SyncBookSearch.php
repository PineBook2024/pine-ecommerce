<?php

namespace App\Jobs;

use App\Modules\Catalog\Services\CatalogService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

class SyncBookSearch implements ShouldQueue
{
    use Queueable;

    public int $tries = 5;

    public function __construct(public int $bookId) {}

    public function backoff(): array
    {
        return [10, 60, 300, 900];
    }

    public function handle(): void
    {
        if (! config('marketplace.meili_enabled')) {
            return;
        }
        $client = Http::baseUrl(config('marketplace.meili_url'))->withToken(config('marketplace.meili_key'))->timeout(10);
        $book = app(CatalogService::class)->publicQuery()->where('books.id', $this->bookId)->first();
        if (! $book) {
            $client->delete('/indexes/books/documents/'.$this->bookId)->throw();

            return;
        }
        $authors = DB::table('authors')->join('book_contributors', 'authors.id', '=', 'book_contributors.author_id')->where('book_id', $book->id)->pluck('name');
        $isbn = DB::table('editions')->where('book_id', $book->id)->whereNotNull('isbn')->whereIn('status', ['approved', 'published'])->pluck('isbn');
        $client->post('/indexes/books/documents?primaryKey=id', [['id' => $book->id, 'slug' => $book->slug, 'title' => $book->title, 'synopsis' => $book->synopsis, 'authors' => $authors->all(), 'isbn' => $isbn->all()]])->throw();
    }
}
