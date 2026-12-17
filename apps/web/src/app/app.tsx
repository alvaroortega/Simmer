import { Link, Route, Routes } from 'react-router';

import { EditRecipePage } from '../recipes/edit-recipe-page';
import { NewRecipePage } from '../recipes/new-recipe-page';
import { RecipePage } from '../recipes/recipe-page';
import styles from './app.module.css';
import { HealthStatus } from './health-status';
import { HomePage } from './home-page';
import { NotFoundPage } from './not-found-page';

/** App shell: a shared header, then the page for the current URL. */
export function App() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link to="/" className={styles.brand}>
          Simmer
        </Link>
        <nav>
          <Link to="/recipes/new">New recipe</Link>
        </nav>
        <HealthStatus />
      </header>

      <main>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/recipes/new" element={<NewRecipePage />} />
          <Route path="/recipes/:recipeId" element={<RecipePage />} />
          <Route path="/recipes/:recipeId/edit" element={<EditRecipePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </div>
  );
}

export default App;
