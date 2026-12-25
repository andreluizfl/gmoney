import shutil
from pathlib import Path

# Diretórios que devem ser ignorados durante a varredura
IGNORE_DIRS = {".git", ".venv", "venv", "env", "node_modules", ".idea", ".vscode"}


def cleanup_django_project():
    base_dir = Path(__file__).resolve().parent
    print(f"Iniciando limpeza em: {base_dir}\n")

    removed_migrations = 0
    removed_pycache_dirs = 0
    removed_pyc_files = 0

    for path in base_dir.rglob("*"):
        # Pula caminhos que contenham qualquer diretório da lista de ignorados
        if any(part in IGNORE_DIRS for part in path.parts):
            continue

        # 1. Remove pastas __pycache__
        if path.is_dir() and path.name == "__pycache__":
            shutil.rmtree(path, ignore_errors=True)
            print(f"[CACHE DIR] Removido: {path.relative_to(base_dir)}")
            removed_pycache_dirs += 1
            continue

        # 2. Remove arquivos .pyc / .pyo soltos (caso existam fora do __pycache__)
        if path.is_file() and path.suffix in {".pyc", ".pyo"}:
            path.unlink(missing_ok=True)
            print(f"[CACHE FILE] Removido: {path.relative_to(base_dir)}")
            removed_pyc_files += 1
            continue

        # 3. Remove arquivos de migração dentro de pastas 'migrations', mantendo __init__.py
        if (
            path.is_file()
            and path.parent.name == "migrations"
            and path.name != "__init__.py"
            and path.suffix == ".py"
        ):
            path.unlink()
            print(f"[MIGRATION] Removido: {path.relative_to(base_dir)}")
            removed_migrations += 1

    print("\n--- Resumo ---")
    print(f"Arquivos de migração removidos: {removed_migrations}")
    print(f"Pastas __pycache__ removidas:   {removed_pycache_dirs}")
    print(f"Arquivos .pyc/.pyo removidos:   {removed_pyc_files}")


if __name__ == "__main__":
    confirm = input(
        "Isso apagará todas as migrações (exceto __init__.py) e caches Python.\n"
        "Deseja continuar? [s/N]: "
    )
    if confirm.strip().lower() == "s":
        cleanup_django_project()
    else:
        print("Operação cancelada.")