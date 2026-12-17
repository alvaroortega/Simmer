import { Link } from 'react-router';

export function HomePage() {
  return (
    <>
      <h1>Your recipes</h1>
      <p>Add a recipe by typing it in. Importing from links and images comes later.</p>
      <p>
        <Link to="/recipes/new">New recipe</Link>
      </p>
    </>
  );
}
