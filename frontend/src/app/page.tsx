import Link from "next/link";
import { SearchForm } from "@/components/search-form";

export default function HomePage() {
  return (
    <>
      <section className="hero">
        <div className="hero-inner">
          <div className="hero-copy">
            <span className="hero-kicker">A more considered way to stay</span>
            <h1>
              Places that
              <br />
              <em>feel like yours.</em>
            </h1>
            <p>
              Discover independent stays with character, warmth, and a little more thought behind
              every detail.
            </p>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="art-circle" />
            <div className="art-building" />
            <div className="art-label">Make room for wonder</div>
          </div>
        </div>
      </section>
      <div className="hero-search">
        <SearchForm />
      </div>
      <section className="content-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">The ADIVKA difference</span>
            <h2>Travel, with more intention.</h2>
          </div>
          <p>Good stays make the journey.</p>
        </div>
        <div className="feature-row">
          <article className="feature-card">
            <span className="feature-number">01</span>
            <h3>Places with a point of view</h3>
            <p>Independent hotels and stays selected for their sense of place.</p>
          </article>
          <article className="feature-card">
            <span className="feature-number">02</span>
            <h3>Clear, considered choices</h3>
            <p>See the room, the price, and what is included before you decide.</p>
          </article>
          <article className="feature-card">
            <span className="feature-number">03</span>
            <h3>Hosts who care</h3>
            <p>Book direct with thoughtful property owners across India.</p>
          </article>
        </div>
      </section>
      <section className="content-section" style={{ marginTop: 0 }}>
        <div className="section-heading">
          <div>
            <span className="eyebrow">Start with a place</span>
            <h2>Where will you wake up?</h2>
          </div>
          <Link className="text-link" href="/search">
            Explore all stays <span aria-hidden="true">→</span>
          </Link>
        </div>
        <p className="muted">
          Search the live ADIVKA catalogue. Only reviewed properties with active rooms appear here.
        </p>
      </section>
    </>
  );
}
