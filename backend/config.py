"""Loads the API settings from rule_attorney.conf (INI format).

Every setting must be present in the file; a missing or invalid value stops
the server at startup with a message naming the section and key. Set the
RULE_ATTORNEY_CONF environment variable to load a different file.
"""

import configparser
import os
from dataclasses import dataclass
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
DEFAULT_CONFIG_PATH = BACKEND_DIR / "rule_attorney.conf"


class ConfigError(RuntimeError):
    pass


@dataclass(frozen=True)
class Settings:
    allowed_origins: list[str]
    max_question_chars: int

    answer_model: str
    answer_temperature: float | None
    system_prompt: str

    n_results: int
    max_context_chunks: int
    max_distance: float | None
    min_context_chunks: int

    expansion_enabled: bool
    expansion_model: str
    expansion_num_queries: int
    expansion_max_tokens: int
    expansion_timeout_seconds: float
    expansion_prompt: str

    debug_include_chunks: bool


def load_settings(path: str | Path | None = None) -> Settings:
    path = Path(path or os.environ.get("RULE_ATTORNEY_CONF") or DEFAULT_CONFIG_PATH)
    if not path.is_file():
        raise ConfigError(f"Config file not found: {path}")

    # interpolation=None so a "%" in a value is taken literally.
    parser = configparser.ConfigParser(interpolation=None)
    parser.read(path, encoding="utf-8")
    base_dir = path.resolve().parent

    def raw(section: str, key: str) -> str:
        try:
            return parser.get(section, key).strip()
        except (configparser.NoSectionError, configparser.NoOptionError) as exc:
            raise ConfigError(f"{path.name}: missing [{section}] {key}") from exc

    def required(section: str, key: str) -> str:
        value = raw(section, key)
        if not value:
            raise ConfigError(f"{path.name}: [{section}] {key} must not be blank")
        return value

    def number(section, key, kind, minimum, maximum=None, optional=False):
        value = raw(section, key) if optional else required(section, key)
        if not value:
            return None
        try:
            result = kind(value)
        except ValueError as exc:
            raise ConfigError(f"{path.name}: [{section}] {key} must be a number, got {value!r}") from exc
        if result < minimum or (maximum is not None and result > maximum):
            limits = f">= {minimum}" if maximum is None else f"between {minimum} and {maximum}"
            raise ConfigError(f"{path.name}: [{section}] {key} must be {limits}, got {value}")
        return result

    def boolean(section: str, key: str) -> bool:
        required(section, key)
        try:
            return parser.getboolean(section, key)
        except ValueError as exc:
            raise ConfigError(f"{path.name}: [{section}] {key} must be true or false") from exc

    def text_file(section: str, key: str, placeholder: str | None = None) -> str:
        file = base_dir / required(section, key)
        try:
            text = file.read_text(encoding="utf-8")
        except OSError as exc:
            raise ConfigError(f"{path.name}: [{section}] {key}: cannot read {file}: {exc}") from exc
        if placeholder and placeholder not in text:
            raise ConfigError(f"{file.name} must contain {placeholder}")
        return text

    origins = [o.strip() for o in required("server", "allowed_origins").split(",") if o.strip()]

    settings = Settings(
        allowed_origins=origins,
        max_question_chars=number("server", "max_question_chars", int, 1),
        answer_model=required("answer", "model"),
        answer_temperature=number("answer", "temperature", float, 0, 2, optional=True),
        system_prompt=text_file("answer", "system_prompt_file", "{context}"),
        n_results=number("retrieval", "n_results", int, 1),
        max_context_chunks=number("retrieval", "max_context_chunks", int, 1),
        max_distance=number("retrieval", "max_distance", float, 0, 2, optional=True),
        min_context_chunks=number("retrieval", "min_context_chunks", int, 0),
        expansion_enabled=boolean("query_expansion", "enabled"),
        expansion_model=required("query_expansion", "model"),
        expansion_num_queries=number("query_expansion", "num_queries", int, 1, 10),
        expansion_max_tokens=number("query_expansion", "max_tokens", int, 16),
        expansion_timeout_seconds=number("query_expansion", "timeout_seconds", float, 1),
        expansion_prompt=text_file("query_expansion", "prompt_file"),
        debug_include_chunks=boolean("debug", "include_retrieved_chunks"),
    )
    if settings.min_context_chunks > settings.max_context_chunks:
        raise ConfigError(
            f"{path.name}: [retrieval] min_context_chunks ({settings.min_context_chunks}) "
            f"is larger than max_context_chunks ({settings.max_context_chunks})"
        )
    return settings
