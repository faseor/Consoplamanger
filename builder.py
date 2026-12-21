import json
import os
import re
import zipfile
from pathlib import Path

# Настройки путей
ROOT_DIR = Path(__file__).resolve().parent
SRC_DIR = ROOT_DIR / "src"
DIST_DIR = ROOT_DIR / "dist"


def get_package_info(package_json_path: Path) -> tuple[str, str]:
    """Читает имя и версию пакета из package.json."""
    if not package_json_path.exists():
        raise FileNotFoundError(f"Не найден файл {package_json_path}")

    with open(package_json_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    name = data.get("name", "Consoplamanger")
    version = data.get("version", "1.0.0")
    # Очищаем имя от недопустимых для имени файла символов
    safe_name = re.sub(r'[\\/*?:"<>|]', "", name).strip()
    return safe_name, version


def validate_structure(src_dir: Path):
    """Проверяет наличие обязательных файлов для SPM-пакета."""
    required = ["package.json", "main.js", "scripts", "assets"]
    missing = [item for item in required if not (src_dir / item).exists()]
    if missing:
        raise FileNotFoundError(
            f"В директории {src_dir} отсутствуют обязательные элементы: {', '.join(missing)}"
        )


def should_ignore(path: Path) -> bool:
    """Фильтр мусорных и системных файлов."""
    ignore_names = {".DS_Store", "Thumbs.db", "__pycache__", ".gitkeep"}
    return path.name in ignore_names or path.name.startswith(".")


def build_package():
    validate_structure(SRC_DIR)

    pkg_name, pkg_version = get_package_info(SRC_DIR / "package.json")
    DIST_DIR.mkdir(parents=True, exist_ok=True)

    archive_name = f"{pkg_name}-v{pkg_version}.zip"
    archive_path = DIST_DIR / archive_name

    print(f"Начинаем сборку пакета: {archive_name}...")

    added_files = 0
    with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for root, dirs, files in os.walk(SRC_DIR):
            root_path = Path(root)

            # Исключаем скрытые папки на лету
            dirs[:] = [d for d in dirs if not should_ignore(root_path / d)]

            for file in files:
                file_path = root_path / file
                if should_ignore(file_path):
                    continue

                # Вычисляем путь внутри архива относительно папки src/
                # В итоге package.json и main.js окажутся в самом корне ZIP-архива
                arcname = file_path.relative_to(SRC_DIR)
                zf.write(file_path, arcname)
                added_files += 1

    size_kb = archive_path.stat().st_size / 1024
    print(f"Сборка успешно завершена!")
    print(f"Файлов упаковано: {added_files}")
    print(f"Итоговый файл: {archive_path} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    build_package()