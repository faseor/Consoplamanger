import json
import os
import re
import zipfile
from pathlib import Path

# Вшитый GUID для релизной сборки (не конфликтует с dev-версией по симлинку)
RELEASE_GUID = "8f4b2e19-6c3a-4d87-9b15-2e7a04c9d316"

# Настройки путей
ROOT_DIR = Path(__file__).resolve().parent
SRC_DIR = ROOT_DIR / "src"
DIST_DIR = ROOT_DIR / "dist"


def get_package_data(package_json_path: Path) -> dict:
    """Читает содержимое package.json."""
    if not package_json_path.exists():
        raise FileNotFoundError(f"Не найден файл {package_json_path}")

    with open(package_json_path, "r", encoding="utf-8") as f:
        return json.load(f)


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

    package_json_path = SRC_DIR / "package.json"
    pkg_data = get_package_data(package_json_path)

    pkg_name = pkg_data.get("name", "Consoplamanger")
    pkg_version = pkg_data.get("version", "1.0.0")
    safe_name = re.sub(r'[\\/*?:"<>|]', "", pkg_name).strip()

    # Подменяем GUID в копии данных для архива (исходный файл в src не трогаем)
    # pkg_data["id"] = RELEASE_GUID
    modified_package_json = json.dumps(pkg_data, ensure_ascii=False, indent=2)

    DIST_DIR.mkdir(parents=True, exist_ok=True)
    archive_name = f"{safe_name}-v{pkg_version}.zip"
    archive_path = DIST_DIR / archive_name

    print(f"Начинаем сборку пакета: {archive_name}...")
    # print(f"Применён релизный GUID: {RELEASE_GUID}")

    added_files = 0
    with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        # Записываем обновлённый package.json из памяти
        zf.writestr("package.json", modified_package_json)
        added_files += 1

        for root, dirs, files in os.walk(SRC_DIR):
            root_path = Path(root)
            dirs[:] = [d for d in dirs if not should_ignore(root_path / d)]

            for file in files:
                file_path = root_path / file

                # Пропускаем исходный package.json, так как уже записали его версию из памяти
                if file_path == package_json_path or should_ignore(file_path):
                    continue

                arcname = file_path.relative_to(SRC_DIR)
                zf.write(file_path, arcname)
                added_files += 1

    size_kb = archive_path.stat().st_size / 1024
    print("Сборка успешно завершена!")
    print(f"Файлов упаковано: {added_files}")
    print(f"Итоговый файл: {archive_path} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    build_package()