export default function ({ level: Level, slug, children }) {
  return (
    <>
      <Level id={slug}>
        <a class="return" href="#toc">§</a>
        {children}
      </Level>
    </>
  );
}
