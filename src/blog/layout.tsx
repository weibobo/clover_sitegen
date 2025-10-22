import "./blog.css";

export const theme = {
  bg: "#271a30",
  fg: "#ffffff",
  primary: "#91ffc6",
};

export function Layout({ meta: { title, description }, date, tags, children }) {
  return (
    <>
      <main>
        <header>
          {/* <a href="/blog">back to clover's garden</a> */}
          <a href="/">back to the home page</a>

          <h1 style="max-width: 30ch">{title}</h1>
          <p class="description">
            <em>{description}</em>
          </p>
          <div class="tag-list">
            <div class="tag date">{date}</div>
            {tags.map((tag) => <div class="tag">{tag}</div>)}
          </div>
          <hr />
        </header>
        {children}
      </main>
    </>
  );
}
