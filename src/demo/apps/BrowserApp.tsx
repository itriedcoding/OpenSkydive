import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  BookOpen,
  CloudRain,
  CloudSun,
  Compass,
  MousePointer2,
  Newspaper,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
  Wind,
} from 'lucide-react';

type PageKind = 'start' | 'guide' | 'weather' | 'news' | 'search';

interface BrowserPage {
  kind: PageKind;
  title: string;
  url: string;
  query?: string;
}

const START_PAGE: BrowserPage = { kind: 'start', title: 'Horizon — New tab', url: 'horizon.demo/start' };
const GUIDE_PAGE: BrowserPage = { kind: 'guide', title: 'How computer-use agents work — Horizon Guide', url: 'openskydive.dev/guide' };
const WEATHER_PAGE: BrowserPage = { kind: 'weather', title: 'Demo forecast — Horizon Weather', url: 'horizon.demo/weather' };
const NEWS_PAGE: BrowserPage = { kind: 'news', title: 'The Signal — Demo news', url: 'horizon.demo/news' };

function resolvePage(rawInput: string): BrowserPage {
  const raw = rawInput.trim();
  const low = raw.toLowerCase();
  if (!raw || low === 'start' || low === 'home' || low === 'new tab') return START_PAGE;

  if (
    /skydive|open.?source|computer.?use|agent|openskydive|\bguide\b|\bdocs?\b|openskydive\.dev|horizon\.demo\/guide/.test(low)
  ) {
    return GUIDE_PAGE;
  }
  if (/weather|forecast|temperature|horizon\.demo\/weather/.test(low)) return WEATHER_PAGE;
  if (/news|headlines|the signal|horizon\.demo\/news/.test(low)) return NEWS_PAGE;

  const query = raw.replace(/^search(?:\s+the\s+web)?(?:\s+for)?\s+/i, '').replace(/^google\s+/i, '');
  return {
    kind: 'search',
    title: `${query} — Horizon Search`,
    url: `search.demo/?q=${encodeURIComponent(query)}`,
    query,
  };
}

const SIGNAL_STORIES = [
  {
    tag: 'Computer use',
    title: 'Agents learn to work at the speed of a conversation',
    blurb: 'New interfaces stream live context to a model and let people steer every step.',
    time: '4 min read',
    tone: 'sky',
  },
  {
    tag: 'Open source',
    title: 'Why small, readable tools win on the desktop',
    blurb: 'A local bridge, one JSON contract, and a planner you can swap out.',
    time: '6 min read',
    tone: 'mint',
  },
  {
    tag: 'Design',
    title: 'The overlay is the interface',
    blurb: 'How pointing, drawing, and short notes turn a chat box into a collaborator.',
    time: '5 min read',
    tone: 'amber',
  },
];

export function BrowserApp() {
  const [history, setHistory] = useState<BrowserPage[]>([START_PAGE]);
  const [index, setIndex] = useState(0);
  const [address, setAddress] = useState('');
  const page = history[index];
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAddress(page.kind === 'start' ? '' : page.url);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [page]);

  const navigate = (raw: string) => {
    const target = resolvePage(raw);
    setHistory((current) => [...current.slice(0, index + 1), target]);
    setIndex((current) => current + 1);
  };

  const submit = () => {
    const value = address.trim();
    if (!value) return;
    navigate(value);
  };

  const goBack = () => {
    if (index > 0) setIndex(index - 1);
  };
  const goForward = () => {
    if (index < history.length - 1) setIndex(index + 1);
  };

  const openShortcut = (target: string) => {
    navigate(target);
  };

  return (
    <div className="browser-app">
      <div className="browser-chrome">
        <div className="browser-nav">
          <button
            type="button"
            className="browser-nav-btn"
            data-agent="browser.back"
            data-agent-name="Back"
            data-agent-role="button"
            data-agent-app="browser"
            aria-label="Back"
            title="Back"
            disabled={index === 0}
            onClick={goBack}
          >
            <ArrowLeft size={16} />
          </button>
          <button
            type="button"
            className="browser-nav-btn"
            data-agent="browser.forward"
            data-agent-name="Forward"
            data-agent-role="button"
            data-agent-app="browser"
            aria-label="Forward"
            title="Forward"
            disabled={index >= history.length - 1}
            onClick={goForward}
          >
            <ArrowRight size={16} />
          </button>
          <button
            type="button"
            className="browser-nav-btn"
            data-agent="browser.refresh"
            data-agent-name="Reload page"
            data-agent-role="button"
            data-agent-app="browser"
            aria-label="Reload page"
            title="Reload page"
            onClick={() => navigate(page.url)}
          >
            <RefreshCw size={14} />
          </button>
        </div>
        <div className="browser-address-wrap">
          <ShieldCheck size={14} className="browser-lock" />
          <input
            className="browser-address"
            data-agent="browser.address"
            data-agent-name="Address bar"
            data-agent-role="textbox"
            data-agent-app="browser"
            value={address}
            placeholder="Search the demo web or type a site"
            aria-label="Address bar"
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => setAddress(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                submit();
              }
            }}
          />
        </div>
        <button
          type="button"
          className="browser-go"
          data-agent="browser.go"
          data-agent-name="Go"
          data-agent-role="button"
          data-agent-app="browser"
          aria-label="Go"
          title="Go"
          onClick={submit}
        >
          <Search size={15} />
        </button>
      </div>

      <div
        className="browser-page"
        ref={scrollRef}
        data-agent="browser.page"
        data-agent-name={`Web page: ${page.title}`}
        data-agent-role="region"
        data-agent-app="browser"
      >
        {page.kind === 'start' && (
          <div className="browser-start">
            <div className="browser-start-logo">
              <span>
                <Compass size={26} strokeWidth={2} />
              </span>
              <strong>Horizon</strong>
            </div>
            <h1>Where to next?</h1>
            <p>Search the demo web or pick a page. Nothing here leaves the safe workspace.</p>
            <button
              type="button"
              className="browser-big-search"
              onClick={() => {
                const input = document.querySelector<HTMLInputElement>('[data-agent="browser.address"]');
                input?.focus();
              }}
            >
              <Search size={17} />
              <span>Search the demo web</span>
              <kbd>Enter</kbd>
            </button>
            <div className="browser-tiles">
              <button
                type="button"
                className="browser-tile"
                data-agent="browser.tile.guide"
                data-agent-name="Open the guide: How computer-use agents work"
                data-agent-role="link"
                data-agent-app="browser"
                onClick={() => openShortcut('openskydive.dev/guide')}
              >
                <span className="tile-icon sky">
                  <BookOpen size={20} />
                </span>
                <strong>Field guide</strong>
                <span>How computer-use agents work</span>
              </button>
              <button
                type="button"
                className="browser-tile"
                data-agent="browser.tile.weather"
                data-agent-name="Open the demo forecast"
                data-agent-role="link"
                data-agent-app="browser"
                onClick={() => openShortcut('weather')}
              >
                <span className="tile-icon amber">
                  <Sun size={20} />
                </span>
                <strong>Weather</strong>
                <span>Your demo forecast</span>
              </button>
              <button
                type="button"
                className="browser-tile"
                data-agent="browser.tile.news"
                data-agent-name="Open The Signal news"
                data-agent-role="link"
                data-agent-app="browser"
                onClick={() => openShortcut('news')}
              >
                <span className="tile-icon mint">
                  <Newspaper size={20} />
                </span>
                <strong>The Signal</strong>
                <span>Three stories for today</span>
              </button>
            </div>
          </div>
        )}

        {page.kind === 'guide' && (
          <article className="browser-guide">
            <div className="guide-hero">
              <span className="guide-kicker">
                <BookOpen size={14} /> HORIZON FIELD GUIDE · 7 MIN READ
              </span>
              <h1>How computer-use agents work</h1>
              <p>
                A computer-use agent sees the screen, decides on a small action, and checks what changed. Here is the
                loop behind OpenSkydive, without the marketing fog.
              </p>
              <div className="guide-byline">
                <span className="guide-avatar">OS</span>
                <span>
                  <strong>OpenSkydive team</strong>
                  <em>Updated December 20, 2026</em>
                </span>
              </div>
            </div>

            <div className="guide-loop">
              <div className="guide-step">
                <span className="guide-num">01</span>
                <div>
                  <h3>
                    <MousePointer2 size={18} /> See
                  </h3>
                  <p>A fresh frame and a list of controls show the agent what is on screen right now.</p>
                </div>
              </div>
              <div className="guide-step">
                <span className="guide-num">02</span>
                <div>
                  <h3>
                    <Compass size={18} /> Plan
                  </h3>
                  <p>The planner picks one small step and explains it in a sentence.</p>
                </div>
              </div>
              <div className="guide-step">
                <span className="guide-num">03</span>
                <div>
                  <h3>
                    <AudioLines size={18} /> Act
                  </h3>
                  <p>A click, a line of text, or a scroll. The pointer moves at a speed you choose.</p>
                </div>
              </div>
              <div className="guide-step">
                <span className="guide-num">04</span>
                <div>
                  <h3>
                    <ShieldCheck size={18} /> Check
                  </h3>
                  <p>Risky steps wait for your review. You can pause, steer, or take over at any time.</p>
                </div>
              </div>
            </div>

            <h2>Two loops, one contract</h2>
            <p>
              The planner returns a small JSON plan: a sentence to say, a few actions, and optional drawings. The same
              plan runs on the demo workspace or on a real desktop through a local bridge that only listens on
              127.0.0.1.
            </p>
            <blockquote>
              “Keep the model swappable. Keep the screen frames in memory. Make every risky step wait for a human.”
            </blockquote>
            <h2>Try it yourself</h2>
            <p>
              Close this page and ask OpenSkydive to take a note, search for something, or send an email. You will see
              each step in the activity line at the top of the screen.
            </p>
          </article>
        )}

        {page.kind === 'weather' && (
          <div className="browser-weather">
            <div className="weather-head">
              <div>
                <span className="weather-kicker">Demo forecast · sample data</span>
                <h1>Harbour City</h1>
                <p>Sunday, December 20 · Clear sky, light breeze</p>
              </div>
              <span className="weather-pill">Safe workspace</span>
            </div>
            <div className="weather-hero">
              <div className="weather-sun">
                <Sun size={58} strokeWidth={1.5} />
              </div>
              <div className="weather-temp">
                21<span>°C</span>
              </div>
              <div className="weather-now">
                <strong>Sunny</strong>
                <span>Feels like 22°</span>
                <span>High 24° · Low 15°</span>
              </div>
            </div>
            <div className="weather-stats">
              <div>
                <Wind size={17} />
                <span>Wind</span>
                <strong>12 km/h</strong>
              </div>
              <div>
                <CloudRain size={17} />
                <span>Rain chance</span>
                <strong>10%</strong>
              </div>
              <div>
                <Sun size={17} />
                <span>UV index</span>
                <strong>5 · Moderate</strong>
              </div>
            </div>
            <div className="weather-week">
              {[
                { day: 'Mon', icon: Sun, high: 23, low: 15, label: 'Sunny' },
                { day: 'Tue', icon: CloudSun, high: 21, low: 14, label: 'Partly cloudy' },
                { day: 'Wed', icon: CloudRain, high: 18, low: 13, label: 'Light rain' },
                { day: 'Thu', icon: CloudSun, high: 20, low: 14, label: 'Clearing' },
              ].map((day) => {
                const Icon = day.icon;
                return (
                  <div className="weather-day" key={day.day}>
                    <span>{day.day}</span>
                    <Icon size={24} strokeWidth={1.8} />
                    <strong>{day.high}°</strong>
                    <em>{day.low}°</em>
                    <small>{day.label}</small>
                  </div>
                );
              })}
            </div>
            <p className="weather-footnote">This forecast is sample content in the demo workspace. It is not live weather data.</p>
          </div>
        )}

        {page.kind === 'news' && (
          <div className="browser-news">
            <div className="news-masthead">
              <div className="news-logo">
                <span className="news-logo-mark">S</span>
                <strong>The Signal</strong>
              </div>
              <span>Demo edition · sample stories</span>
            </div>
            <article className="news-lead">
              <div className="news-lead-art">
                <span className="news-orbit orbit-one" />
                <span className="news-orbit orbit-two" />
                <span className="news-lead-cursor">
                  <MousePointer2 size={30} />
                </span>
                <div className="news-art-caption">Illustration · OpenSkydive</div>
              </div>
              <div className="news-lead-copy">
                <span className="news-tag">Cover story</span>
                <h1>Agents learn to work at the speed of a conversation</h1>
                <p>
                  A new generation of interfaces streams live context to a model and lets people steer every step.
                  The result feels less like a command line and more like a colleague at the next desk.
                </p>
                <div className="news-meta">
                  <span className="guide-avatar small">AR</span>
                  <span>Amara Reed · Dec 20, 2026 · 4 min read</span>
                </div>
              </div>
            </article>
            <div className="news-grid">
              {SIGNAL_STORIES.slice(1).map((story) => (
                <article className={`news-card tone-${story.tone}`} key={story.title}>
                  <span className="news-tag">{story.tag}</span>
                  <h3>{story.title}</h3>
                  <p>{story.blurb}</p>
                  <span className="news-meta-line">{story.time}</span>
                </article>
              ))}
              <article className="news-card newsletter-card">
                <span className="news-tag">Newsletter</span>
                <h3>The Sunday Brief</h3>
                <p>Three useful ideas about software, design, and the people who use it.</p>
                <span className="news-meta-line">Sample content in the demo workspace</span>
              </article>
            </div>
          </div>
        )}

        {page.kind === 'search' && (
          <div className="browser-search">
            <div className="search-head">
              <span className="search-logo">
                <Search size={19} /> Horizon Search
              </span>
              <span className="search-count">Demo index · 3 results for “{page.query}”</span>
            </div>
            <div className="search-result-list">
              <button
                type="button"
                className="search-result"
                data-agent="browser.result.guide"
                data-agent-name="Result: How computer-use agents work"
                data-agent-role="link"
                data-agent-app="browser"
                onClick={() => navigate('openskydive.dev/guide')}
              >
                <span className="search-result-url">openskydive.dev › guide</span>
                <strong>How computer-use agents work</strong>
                <p>A plain-language guide to the see, plan, act, check loop behind OpenSkydive.</p>
                <span className="search-open">
                  Open result <ArrowUpRight size={13} />
                </span>
              </button>
              <button
                type="button"
                className="search-result"
                data-agent="browser.result.news"
                data-agent-name="Result: The Signal — Agents learn to work at the speed of a conversation"
                data-agent-role="link"
                data-agent-app="browser"
                onClick={() => navigate('news')}
              >
                <span className="search-result-url">horizon.demo › news</span>
                <strong>Agents learn to work at the speed of a conversation</strong>
                <p>The Signal covers the interface shift from turn-by-turn prompts to live collaboration.</p>
                <span className="search-open">
                  Open result <ArrowUpRight size={13} />
                </span>
              </button>
              <button
                type="button"
                className="search-result"
                data-agent="browser.result.weather"
                data-agent-name="Result: Demo forecast"
                data-agent-role="link"
                data-agent-app="browser"
                onClick={() => navigate('weather')}
              >
                <span className="search-result-url">horizon.demo › weather</span>
                <strong>Harbour City — demo forecast</strong>
                <p>Sunny, 21°C, with a light breeze. Sample data for the safe demo workspace.</p>
                <span className="search-open">
                  Open result <ArrowUpRight size={13} />
                </span>
              </button>
            </div>
            <div className="search-note">
              <ShieldCheck size={15} />
              <span>
                The demo browser only opens built-in pages. Real browsing happens in your own browser or through the
                desktop bridge.
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
