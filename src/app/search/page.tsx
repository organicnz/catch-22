import type { Metadata } from 'next';
import Link from 'next/link';
import { ProductCard } from '@/components/products/ProductCard';
import {
  normalizeSearchQuery,
  type RankedContentRow,
  type RankedProductRow,
  searchContentRanked,
  searchProductsRanked,
} from '@/lib/queries/search';
import { isSpamContent } from '@/lib/sanitize';
import { createPublicClient } from '@/lib/supabase-server';

// Search results are per-user request-time views — never index them.
export const metadata: Metadata = {
  title: 'Search — Catch-22',
  description: 'Search gear, logbook stories and pages across Catch-22.',
  robots: { index: false, follow: true },
};

import { Suspense } from 'react';

/**
 * The shell (heading + layout) is static and commits immediately; only the
 * results depend on the query, so they stream in behind Suspense. Reading
 * `searchParams` in the page itself would block the whole route's prerender.
 */
export const instant = {
  unstable_samples: [{ searchParams: { q: null } }],
};

export default function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  return (
    <div className="bg-white min-h-[70vh]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-(--header-h) pb-12">
        <div className="flex flex-col mb-10">
          <h1 className="text-4xl font-black tracking-tight text-secondary uppercase">
            Search Results
          </h1>
          <div className="h-1.5 w-24 bg-primary mt-3" />
        </div>
        <Suspense fallback={<SearchSkeleton />}>
          <SearchResults searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

async function SearchResults({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const supabase = createPublicClient();
  const resolvedParams = await searchParams;
  const q = typeof resolvedParams.q === 'string' ? normalizeSearchQuery(resolvedParams.q) : '';

  let products: RankedProductRow[] = [];
  let posts: RankedContentRow[] = [];

  if (q) {
    const [rankedProducts, rankedContent] = await Promise.all([
      searchProductsRanked(supabase, q),
      searchContentRanked(supabase, q),
    ]);

    if (rankedProducts && rankedContent) {
      // Primary path: Postgres full-text search with relevance ranking.
      products = rankedProducts;
      posts = rankedContent;
    } else {
      // Fallback for schemas whose migrations have not applied yet
      // (fresh preview environments): the legacy ILIKE scan.
      const { data: prodData } = await supabase
        .from('products')
        .select('id, name, slug, price, regular_price, sale_price, image_url, stock_status')
        .ilike('name', `%${q}%`)
        .eq('stock_status', 'instock')
        .order('created_at', { ascending: false })
        .limit(24);

      const { data: contentData } = await supabase
        .from('content')
        .select('id, title, slug, type, created_at')
        .or(`title.ilike.%${q}%,body.ilike.%${q}%`)
        .eq('status', 'publish')
        .limit(10);

      products = prodData || [];
      posts = contentData || [];
    }

    posts = posts.filter((item) => !isSpamContent(item.title));
  }

  return (
    <>
      <p className="mt-4 mb-10 text-slate-600 font-bold uppercase tracking-widest text-xs">
        Results for <span className="text-primary-ink">&ldquo;{q}&rdquo;</span>
      </p>

      {/* Product Results */}
      {products.length > 0 && (
        <div className="mb-20">
          <h2 className="text-2xl font-black text-secondary uppercase tracking-widest mb-8 border-b-2 border-primary pb-2 inline-block">
            Gear Found
          </h2>
          <div className="grid grid-cols-1 gap-y-10 gap-x-8 sm:grid-cols-2 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </div>
      )}

      {/* Content Results */}
      {posts.length > 0 && (
        <div className="mb-20">
          <h2 className="text-2xl font-black text-secondary uppercase tracking-widest mb-8 border-b-2 border-primary pb-2 inline-block">
            From the Logbook & Pages
          </h2>
          <div className="grid gap-6 max-w-3xl">
            {posts.map((post) => (
              <div
                key={post.id}
                className="p-6 bg-slate-50 rounded-2xl border border-slate-100 hover:bg-white hover:shadow-md transition-all"
              >
                <h3 className="text-lg font-black text-secondary uppercase mb-2">
                  <Link href={`/${post.slug}`} className="hover:text-primary transition-colors">
                    {post.title}
                  </Link>
                </h3>
                <div className="flex items-center gap-4">
                  <span className="text-[10px] font-black bg-slate-200 text-slate-700 px-2 py-0.5 rounded uppercase tracking-widest">
                    {post.type || 'Content'}
                  </span>
                  <span className="text-[10px] font-bold text-slate-600 uppercase tracking-widest">
                    {post.created_at ? new Date(post.created_at).toLocaleDateString() : 'No date'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {products.length === 0 && posts.length === 0 && (
        <div className="text-center py-24 bg-slate-50 rounded-3xl border border-dashed border-slate-200">
          <p className="text-slate-600 font-black uppercase tracking-widest mb-6">
            No matches found.
          </p>
          <Link
            href="/products"
            className="inline-block border-2 border-secondary text-secondary hover:bg-secondary hover:text-white font-black py-3 px-8 rounded-full transition-all uppercase tracking-widest text-xs"
          >
            Browse all gear
          </Link>
        </div>
      )}
    </>
  );
}

function SearchSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="h-4 w-56 bg-slate-100 rounded mb-10" />
      <div className="h-7 w-40 bg-slate-100 rounded mb-8" />
      <div className="grid grid-cols-1 gap-y-10 gap-x-8 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((card) => (
          <div key={card} className="rounded-3xl border border-slate-100 overflow-hidden">
            <div className="h-60 bg-slate-100" />
            <div className="p-5 space-y-3">
              <div className="h-4 w-2/3 bg-slate-100 rounded" />
              <div className="h-4 w-1/3 bg-slate-100 rounded" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
