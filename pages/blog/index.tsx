import { NextSeo } from "next-seo";
import Head from "next/head";
import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import type { GetStaticProps } from "next";

import { Header } from "@components/Header";
import { TriagemAuditivaFooter } from "@components/Common/TriagemAuditivaFooter";
import { WhatsAppLeadButton } from "@components/Common/WhatsAppLeadButton";
import { trackButtonClick } from "@lib/analytics";
import { getSEOMeta } from "@lib/seo";
import { generateBlogIndexSchema } from "@lib/schema";
import { absoluteUrl } from "@lib/site-url";
import type { BlogTopicOption } from "@lib/blog";

interface BlogIndexCard {
  slug: string;
  title: string;
  excerpt: string;
  author: string;
  date: string;
  topics: string[];
  topicLabels: string[];
  featured: boolean;
  featuredImage?: string;
  readTime: number;
  searchText: string;
}

const POSTS_PER_PAGE = 12;
const FEATURED_CAROUSEL_ID = "featured-posts-carousel";

const getAllBlogPosts = async () => {
  const { getAllBlogPosts: loadAllBlogPosts } = await import("@lib/blog");
  return loadAllBlogPosts();
};

const getAllBlogTopics = async () => {
  const { getAllBlogTopics: loadAllBlogTopics } = await import("@lib/blog");
  return loadAllBlogTopics();
};

const formatDate = (dateString: string): string => {
  const date = new Date(dateString);
  return date.toLocaleDateString("pt-BR", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
};

interface BlogIndexProps {
  initialPosts: BlogIndexCard[];
  topics: Array<BlogTopicOption & { count: number }>;
  totalCount: number;
}

function normalizeSearchValue(value: string): string {
  return value.trim().toLowerCase();
}

export default function BlogIndexPage({
  initialPosts,
  topics,
  totalCount,
}: BlogIndexProps) {
  const router = useRouter();
  const [posts, setPosts] = useState(initialPosts);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedTopic, setSelectedTopic] = useState<string>("all");
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    let cancelled = false;

    fetch("/blog-search.json")
      .then((response) => {
        if (!response.ok) {
          throw new Error("blog search index unavailable");
        }
        return response.json() as Promise<{ posts?: BlogIndexCard[] }>;
      })
      .then((data) => {
        if (!cancelled && Array.isArray(data.posts) && data.posts.length > 0) {
          setPosts(data.posts);
          setCatalogLoaded(true);
        }
      })
      .catch(() => {
        setCatalogLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!router.isReady) {
      return;
    }

    const querySearch = typeof router.query.q === "string" ? router.query.q : "";
    const queryTopic =
      typeof router.query.topic === "string" ? router.query.topic : "all";
    const queryPageRaw =
      typeof router.query.page === "string" ? Number.parseInt(router.query.page, 10) : 1;
    const queryPage =
      Number.isFinite(queryPageRaw) && queryPageRaw > 0 ? queryPageRaw : 1;
    const topicExists = topics.some((topic) => topic.value === queryTopic);

    setSearchTerm(querySearch);
    setSelectedTopic(topicExists ? queryTopic : "all");
    setCurrentPage(queryPage);
  }, [router.isReady, router.query.q, router.query.topic, router.query.page, topics]);

  const syncFilters = useCallback(
    (nextSearch: string, nextTopic: string, nextPage = 1) => {
      if (!router.isReady) {
        return;
      }

      const query: Record<string, string> = {};

      if (nextSearch.trim()) {
        query.q = nextSearch.trim();
      }

      if (nextTopic !== "all") {
        query.topic = nextTopic;
      }

      if (nextPage > 1) {
        query.page = String(nextPage);
      }

      void router.replace({ pathname: router.pathname, query }, undefined, {
        shallow: true,
        scroll: false,
      });
    },
    [router],
  );

  const filteredPosts = useMemo(() => {
    const normalizedSearch = normalizeSearchValue(searchTerm);

    return posts.filter((post) => {
      const matchesTopic =
        selectedTopic === "all" || post.topics.includes(selectedTopic);
      const matchesSearch =
        !normalizedSearch || post.searchText.includes(normalizedSearch);

      return matchesTopic && matchesSearch;
    });
  }, [posts, searchTerm, selectedTopic]);

  const topicStats = useMemo(() => {
    if (!catalogLoaded) {
      return topics.filter((topic) => topic.count > 0);
    }

    return topics
      .map((topic) => ({
        ...topic,
        count: posts.filter((post) => post.topics.includes(topic.value)).length,
      }))
      .filter((topic) => topic.count > 0);
  }, [catalogLoaded, posts, topics]);

  const publishedCount = catalogLoaded ? posts.length : totalCount;

  const featuredPosts = useMemo(
    () => posts.filter((post) => post.featured),
    [posts],
  );

  const totalPages = Math.max(1, Math.ceil(filteredPosts.length / POSTS_PER_PAGE));
  const visiblePage = Math.min(currentPage, totalPages);
  const paginatedPosts = useMemo(() => {
    const startIndex = (visiblePage - 1) * POSTS_PER_PAGE;
    return filteredPosts.slice(startIndex, startIndex + POSTS_PER_PAGE);
  }, [filteredPosts, visiblePage]);

  useEffect(() => {
    if (visiblePage === currentPage) {
      return;
    }

    setCurrentPage(visiblePage);
    syncFilters(searchTerm, selectedTopic, visiblePage);
  }, [currentPage, visiblePage, searchTerm, selectedTopic, syncFilters]);

  const changePage = (nextPage: number) => {
    const boundedPage = Math.min(Math.max(nextPage, 1), totalPages);
    setCurrentPage(boundedPage);
    syncFilters(searchTerm, selectedTopic, boundedPage);
  };

  const seo = getSEOMeta({
    title: "Blog",
    description:
      "Leia artigos sobre perda auditiva, aparelhos Philips HearLink, tecnologia, adaptação e cuidados com a audição.",
    canonical: absoluteUrl("/blog/"),
  });

  const blogSchema = generateBlogIndexSchema(
    posts.map((post) => ({
      title: post.title,
      url: absoluteUrl(`/blog/${post.slug}/`),
    })),
    {
      url: absoluteUrl("/blog/"),
    },
  );

  const hasActiveFilters = Boolean(searchTerm.trim()) || selectedTopic !== "all";

  return (
    <>
      <NextSeo {...seo} />
      <Head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(blogSchema) }}
        />
      </Head>
      <Header />
      <main>
        <section className="hero-gradient relative overflow-hidden py-16 md:py-24">
          <div className="absolute top-[-10%] left-[-5%] w-64 h-64 bg-white/20 rounded-full blur-3xl" />
          <div className="absolute bottom-[-5%] right-[5%] w-96 h-96 bg-auditik-yellow/20 rounded-full blur-3xl" />

          <div className="container-wide relative z-10 grid grid-cols-1 lg:grid-cols-[1.2fr_0.8fr] gap-12 items-center">
            <div>
              <span className="inline-block px-4 py-1.5 bg-auditik-blue/10 text-auditik-blue rounded-full text-xs font-bold uppercase tracking-widest mb-6">
                Conteúdo para orientar sua decisão
              </span>
              <h1 className="text-4xl md:text-6xl font-extrabold text-slate-900 leading-[1.05] mb-6 max-w-3xl">
                Blog Auditik sobre{" "}
                <span className="text-auditik-blue">
                  audição, tecnologia e cuidado real
                </span>
              </h1>
              <p className="text-slate-600 text-lg md:text-xl leading-relaxed max-w-2xl mb-8">
                Encontre artigos sobre sinais de perda auditiva, aparelhos Philips
                HearLink, adaptação, manutenção, convênios e tudo o que ajuda a tomar
                uma decisão mais segura.
              </p>
              <div className="grid gap-4 md:grid-cols-[1fr_auto] max-w-2xl">
                <label className="block">
                  <span className="sr-only">Pesquisar artigos</span>
                  <div className="relative">
                    <span className="material-symbols-outlined absolute left-5 top-1/2 -translate-y-1/2 text-slate-400">
                      search
                    </span>
                    <input
                      type="search"
                      value={searchTerm}
                      onChange={(event) => {
                        const nextSearch = event.target.value;
                        setSearchTerm(nextSearch);
                        setCurrentPage(1);
                        syncFilters(nextSearch, selectedTopic, 1);
                      }}
                      placeholder="Pesquisar por tema, palavra-chave ou autor"
                      className="w-full rounded-full border border-white/70 bg-white/90 py-4 pl-14 pr-5 text-slate-900 shadow-xl shadow-slate-900/5 outline-none transition focus:border-auditik-blue focus:bg-white"
                    />
                  </div>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm("");
                    setSelectedTopic("all");
                    setCurrentPage(1);
                    syncFilters("", "all", 1);
                  }}
                  className={`inline-flex min-h-11 items-center justify-center rounded-full px-6 py-3 font-bold transition-colors ${
                    hasActiveFilters
                      ? "bg-slate-900 text-white hover:bg-slate-800"
                      : "bg-white/60 text-slate-400 cursor-default"
                  }`}
                >
                  Limpar filtros
                </button>
              </div>
            </div>

            <div className="bg-white/85 backdrop-blur rounded-[2rem] p-8 shadow-2xl shadow-slate-900/10 border border-white/60">
              <div className="grid grid-cols-2 gap-4 mb-8">
                <div className="rounded-3xl bg-bg-light-blue p-5">
                  <p className="text-3xl font-extrabold text-auditik-blue">
                    {publishedCount}
                  </p>
                  <p className="text-sm text-slate-600 mt-1">artigos publicados</p>
                </div>
                <div className="rounded-3xl bg-bg-light-blue p-5">
                  <p className="text-3xl font-extrabold text-auditik-blue">
                    {topicStats.length}
                  </p>
                  <p className="text-sm text-slate-600 mt-1">temas especializados</p>
                </div>
              </div>
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
                  Use os filtros para afinar a leitura
                </p>
                <p className="text-slate-600 leading-relaxed">
                  Os temas abaixo refletem a estrutura editorial do blog. Isso facilita
                  a manutenção do conteúdo no TinaCMS e torna a navegação mais
                  previsível para os visitantes.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="py-12 bg-white border-b border-slate-100">
          <div className="container-wide">
            <div className="flex items-center justify-between gap-4 mb-6">
              <h2 className="text-xl md:text-2xl font-extrabold text-slate-900">
                Temas do blog
              </h2>
              <p className="text-sm text-slate-500">
                {catalogLoaded || hasActiveFilters
                  ? filteredPosts.length
                  : publishedCount}{" "}
                de {publishedCount} artigo(s) visível(is)
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedTopic("all");
                  setCurrentPage(1);
                  syncFilters(searchTerm, "all", 1);
                }}
                className={`inline-flex min-h-11 items-center rounded-full px-4 py-3 text-sm font-bold transition-colors ${
                  selectedTopic === "all"
                    ? "bg-auditik-blue text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                Todos ({publishedCount})
              </button>
              {topicStats.map((topic) => (
                <button
                  key={topic.value}
                  type="button"
                  onClick={() => {
                    setSelectedTopic(topic.value);
                    setCurrentPage(1);
                    syncFilters(searchTerm, topic.value, 1);
                    trackButtonClick("blog_topic_filter", {
                      section: "blog_index",
                      topic: topic.value,
                    });
                  }}
                  className={`inline-flex min-h-11 items-center rounded-full px-4 py-3 text-sm font-bold transition-colors ${
                    selectedTopic === topic.value
                      ? "bg-auditik-blue text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {topic.label} ({topic.count})
                </button>
              ))}
            </div>
          </div>
        </section>

        {featuredPosts.length > 0 && (
          <section className="py-10 bg-white border-b border-slate-100">
            <div className="container-wide">
              <div className="flex items-center justify-between gap-4 mb-6">
                <h2 className="text-xl md:text-2xl font-extrabold text-slate-900">
                  Artigos em destaque
                </h2>
                {featuredPosts.length > 1 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const container = document.getElementById(FEATURED_CAROUSEL_ID);
                        container?.scrollBy({ left: -360, behavior: "smooth" });
                      }}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors"
                      aria-label="Ver destaques anteriores"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const container = document.getElementById(FEATURED_CAROUSEL_ID);
                        container?.scrollBy({ left: 360, behavior: "smooth" });
                      }}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors"
                      aria-label="Ver próximos destaques"
                    >
                      →
                    </button>
                  </div>
                )}
              </div>
              <div
                id={FEATURED_CAROUSEL_ID}
                className="flex gap-5 overflow-x-auto pb-3 snap-x snap-mandatory scroll-smooth"
              >
                {featuredPosts.map((post) => (
                  <article
                    key={`featured-${post.slug}`}
                    className="min-w-[290px] max-w-[340px] flex-1 snap-start rounded-[1.75rem] border border-slate-100 bg-white shadow-md shadow-slate-900/5 overflow-hidden"
                  >
                    {post.featuredImage ? (
                      <div className="relative h-44 bg-slate-100">
                        <Image
                          src={post.featuredImage}
                          alt={post.title}
                          fill
                          className="object-cover"
                          sizes="(max-width: 768px) 85vw, 340px"
                        />
                      </div>
                    ) : (
                      <div className="h-44 bg-gradient-to-br from-auditik-blue/10 to-auditik-yellow/20" />
                    )}
                    <div className="p-6">
                      <span className="inline-flex rounded-full bg-auditik-blue/10 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-auditik-blue mb-4">
                        Destaque
                      </span>
                      <h3 className="text-lg font-extrabold text-slate-900 mb-2 line-clamp-2">
                        {post.title}
                      </h3>
                      <p className="text-sm text-slate-600 mb-5 line-clamp-3">
                        {post.excerpt}
                      </p>
                      <Link
                        href={`/blog/${post.slug}`}
                        className="inline-flex min-h-11 items-center font-bold text-auditik-blue hover:text-auditik-dark-blue transition-colors"
                      >
                        Ler destaque →
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}

        <section className="py-16 bg-bg-light-blue">
          <div className="container-wide">
            {filteredPosts.length > 0 ? (
              <div className="grid gap-8 md:grid-cols-2 xl:grid-cols-3">
                {paginatedPosts.map((post) => (
                  <article
                    key={post.slug}
                    className="bg-white rounded-[2rem] overflow-hidden border border-white shadow-lg shadow-slate-900/5 transition-transform hover:-translate-y-1"
                  >
                    {post.featuredImage ? (
                      <div className="relative h-56 bg-slate-100">
                        <Image
                          src={post.featuredImage}
                          alt={post.title}
                          fill
                          className="object-cover"
                          sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
                        />
                      </div>
                    ) : (
                      <div className="h-56 bg-gradient-to-br from-auditik-blue/10 to-auditik-yellow/20" />
                    )}
                    <div className="p-7">
                      <div className="flex flex-wrap items-center gap-2 mb-4">
                        {post.topicLabels.slice(0, 2).map((topicLabel) => (
                          <span
                            key={topicLabel}
                            className="rounded-full bg-auditik-yellow px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-auditik-dark-blue"
                          >
                            {topicLabel}
                          </span>
                        ))}
                        {post.featured && (
                          <span className="rounded-full bg-auditik-blue/10 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-auditik-blue">
                            Destaque
                          </span>
                        )}
                      </div>
                      <h3 className="text-xl font-extrabold text-slate-900 mb-3 leading-tight line-clamp-2">
                        {post.title}
                      </h3>
                      <p className="text-slate-600 leading-relaxed mb-5 line-clamp-3">
                        {post.excerpt}
                      </p>
                      <div className="flex items-center justify-between gap-4 text-sm text-slate-500 mb-5">
                        <span>Por {post.author}</span>
                        <span>{formatDate(post.date)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-sm font-semibold text-auditik-blue">
                          {post.readTime} min de leitura
                        </span>
                        <Link
                          href={`/blog/${post.slug}`}
                          className="inline-flex min-h-11 items-center px-2 font-bold text-slate-900 hover:text-auditik-blue transition-colors"
                        >
                          Ler artigo →
                        </Link>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="rounded-[2rem] border border-dashed border-slate-300 bg-white p-12 text-center">
                <p className="text-xl font-bold text-slate-900 mb-3">
                  Nenhum artigo encontrado com esses filtros.
                </p>
                <p className="text-slate-600 mb-6 max-w-xl mx-auto">
                  Tente remover a busca, trocar o tema selecionado ou combinar uma
                  palavra-chave diferente para encontrar o conteúdo desejado.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm("");
                    setSelectedTopic("all");
                    setCurrentPage(1);
                    syncFilters("", "all", 1);
                  }}
                  className="cta-button-primary"
                >
                  Limpar filtros
                </button>
              </div>
            )}

            {!catalogLoaded && totalCount > initialPosts.length && (
              <p className="mt-8 text-center text-sm text-slate-500">
                Carregando os demais artigos para busca e paginação.
              </p>
            )}

            {filteredPosts.length > 0 && totalPages > 1 && (
              <nav
                className="mt-10 flex flex-wrap items-center justify-center gap-2"
                aria-label="Paginação dos artigos"
              >
                <button
                  type="button"
                  onClick={() => changePage(visiblePage - 1)}
                  disabled={visiblePage === 1}
                  className="inline-flex min-h-11 items-center rounded-full px-4 py-2 text-sm font-bold bg-white text-slate-700 border border-slate-200 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-100 transition-colors"
                >
                  Anterior
                </button>
                {Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => (
                  <button
                    key={page}
                    type="button"
                    onClick={() => changePage(page)}
                    className={`inline-flex h-11 min-w-11 items-center justify-center rounded-full px-3 text-sm font-bold transition-colors ${
                      page === visiblePage
                        ? "bg-auditik-blue text-white"
                        : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                    }`}
                    aria-current={page === visiblePage ? "page" : undefined}
                  >
                    {page}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => changePage(visiblePage + 1)}
                  disabled={visiblePage === totalPages}
                  className="inline-flex min-h-11 items-center rounded-full px-4 py-2 text-sm font-bold bg-white text-slate-700 border border-slate-200 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-100 transition-colors"
                >
                  Próxima
                </button>
              </nav>
            )}

            <section className="mt-20 bg-auditik-blue text-white rounded-[3rem] overflow-hidden relative">
              <div className="relative z-10 grid gap-8 lg:grid-cols-[1.2fr_0.8fr] items-center p-10 md:p-14">
                <div>
                  <span className="inline-block px-4 py-1.5 bg-white/10 text-white rounded-full text-xs font-bold uppercase tracking-widest mb-6">
                    Precisa de orientação personalizada?
                  </span>
                  <h2 className="text-3xl md:text-5xl font-extrabold mb-4 max-w-2xl">
                    Quer ajuda para escolher o melhor caminho para sua audição?
                  </h2>
                  <p className="text-blue-100 text-lg leading-relaxed max-w-2xl">
                    Fale com a equipe Auditik para tirar dúvidas, agendar uma avaliação
                    e entender qual solução faz sentido para o seu caso.
                  </p>
                </div>
                <div className="flex w-full flex-col gap-4 lg:justify-self-end lg:min-w-[320px]">
                  <Link
                    href="/contato"
                    onClick={() =>
                      trackButtonClick("blog_index_cta_contact", {
                        section: "blog_index_cta",
                      })
                    }
                    className="inline-flex min-h-11 w-full items-center justify-center bg-auditik-yellow hover:bg-yellow-400 text-slate-900 font-bold py-3 px-6 sm:px-8 rounded-full text-center transition-colors"
                  >
                    Falar com a Auditik
                  </Link>
                  <WhatsAppLeadButton
                    buttonName="blog_index_cta_whatsapp"
                    leadSource="Website Blog Index"
                    trackingParams={{ section: "blog_index_cta" }}
                    whatsappMessage="Olá Auditik, gostaria de conversar sobre a audição e os aparelhos Philips HearLink."
                    className="inline-flex min-h-11 w-full items-center justify-center bg-white/10 hover:bg-white/20 text-white font-bold py-3 px-6 sm:px-8 rounded-full text-center border border-white/20 transition-colors"
                  >
                    Iniciar conversa no WhatsApp
                  </WhatsAppLeadButton>
                </div>
              </div>
            </section>
          </div>
        </section>
      </main>
      <TriagemAuditivaFooter />
    </>
  );
}

function toBlogIndexCard(post: {
  slug: string;
  title: string;
  excerpt: string;
  author: string;
  date: string;
  topics: string[];
  topicLabels: string[];
  featured: boolean;
  featuredImage?: string;
  readTime: number;
  searchText: string;
}): BlogIndexCard {
  return {
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt,
    author: post.author,
    date: post.date,
    topics: post.topics,
    topicLabels: post.topicLabels,
    featured: post.featured,
    ...(post.featuredImage ? { featuredImage: post.featuredImage } : {}),
    readTime: post.readTime,
    searchText: post.searchText,
  };
}

export const getStaticProps: GetStaticProps<BlogIndexProps> = async () => {
  try {
    const allPosts = await getAllBlogPosts();
    const topicOptions = await getAllBlogTopics();
    const cards = allPosts.map(toBlogIndexCard);
    const fs = await import("fs");
    const path = await import("path");
    const indexPath = path.join(process.cwd(), "public", "blog-search.json");

    fs.writeFileSync(indexPath, JSON.stringify({ posts: cards }));

    const firstPage = cards.slice(0, POSTS_PER_PAGE);
    const listedSlugs = new Set(firstPage.map((post) => post.slug));
    const initialPosts = [
      ...firstPage,
      ...cards.filter((post) => post.featured && !listedSlugs.has(post.slug)),
    ];
    const topics = topicOptions.map((topic) => ({
      ...topic,
      count: cards.filter((post) => post.topics.includes(topic.value)).length,
    }));

    return {
      props: {
        initialPosts,
        topics,
        totalCount: cards.length,
      },
    };
  } catch (error) {
    console.error("Error loading blog posts:", error);

    return {
      props: {
        initialPosts: [],
        topics: [],
        totalCount: 0,
      },
    };
  }
};
