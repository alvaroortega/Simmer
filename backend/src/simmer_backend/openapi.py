"""Write the API's OpenAPI schema to a file (used to generate frontend types).

Usage: python -m simmer_backend.openapi <output.json>
"""

import json
import sys
from pathlib import Path

from simmer_backend.main import app


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit("usage: python -m simmer_backend.openapi <output.json>")
    Path(sys.argv[1]).write_text(json.dumps(app.openapi(), indent=2) + "\n")


if __name__ == "__main__":
    main()
