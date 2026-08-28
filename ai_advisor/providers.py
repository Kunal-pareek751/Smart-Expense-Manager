"""
AI provider abstraction for the spending advisor.

The application never talks to a provider directly. Views and services use
`get_provider()` which returns a configured provider instance, or None when
no provider is available — in that case the rule-based fallback is used.

Provider credentials are read from environment variables only:
    AI_PROVIDER=openai          (openai | none)
    OPENAI_API_KEY=...          (required for the openai provider)
    OPENAI_MODEL=gpt-4o-mini    (optional)
    AI_TIMEOUT_SECONDS=20       (optional, external request timeout)
"""

import logging
import os

logger = logging.getLogger(__name__)

DEFAULT_MODEL = "gpt-4o-mini"
DEFAULT_TIMEOUT_SECONDS = 20.0


class AIProviderError(Exception):
    """Raised when the AI provider cannot produce a response."""


class AITimeoutError(AIProviderError):
    """Raised when the AI provider request times out."""


class BaseAIProvider:
    """Interface every AI provider must implement."""

    name = "base"

    def is_configured(self):
        raise NotImplementedError

    def generate_advice(self, messages):
        """
        Receive chat `messages` ([{"role": ..., "content": ...}, ...]) and
        return the raw assistant text content.
        Must raise AIProviderError (or a subclass) on any failure.
        """
        raise NotImplementedError


class OpenAIProvider(BaseAIProvider):
    name = "openai"

    def __init__(self, api_key=None, model=None, timeout=None):
        self.api_key = api_key or os.getenv("OPENAI_API_KEY")
        self.model = model or os.getenv("OPENAI_MODEL", DEFAULT_MODEL)
        raw_timeout = timeout if timeout is not None else os.getenv("AI_TIMEOUT_SECONDS", DEFAULT_TIMEOUT_SECONDS)
        try:
            self.timeout = float(raw_timeout)
        except (TypeError, ValueError):
            self.timeout = DEFAULT_TIMEOUT_SECONDS
        if self.timeout <= 0:
            self.timeout = DEFAULT_TIMEOUT_SECONDS

    def is_configured(self):
        return bool(self.api_key)

    def generate_advice(self, messages):
        if not self.is_configured():
            raise AIProviderError("Provider is not configured: missing API key.")

        try:
            import openai
            from openai import OpenAI
        except ImportError as exc:
            logger.warning("OpenAI SDK is not installed.")
            raise AIProviderError("AI SDK is not installed.") from exc

        client = OpenAI(api_key=self.api_key, timeout=self.timeout, max_retries=0)

        try:
            response = client.chat.completions.create(
                model=self.model,
                messages=messages,
                temperature=0.4,
                response_format={"type": "json_object"},
            )
        except openai.APITimeoutError as exc:
            logger.warning("AI provider timed out after %.1fs.", self.timeout)
            raise AITimeoutError("AI provider request timed out.") from exc
        except openai.APIError as exc:
            logger.warning("AI provider error: %s", type(exc).__name__)
            raise AIProviderError("AI provider request failed.") from exc
        except Exception as exc:
            logger.warning("Unexpected AI provider error: %s", type(exc).__name__)
            raise AIProviderError("AI provider request failed.") from exc

        content = response.choices[0].message.content if response.choices else None
        if not content or not content.strip():
            logger.warning("AI provider returned an empty response.")
            raise AIProviderError("AI provider returned an empty response.")
        return content


def get_provider():
    """
    Factory returning a configured AI provider, or None when the advisor
    should fall back to rule-based advice. Never raises.
    """
    provider_name = os.getenv("AI_PROVIDER", "openai").strip().lower()
    if provider_name in ("", "none", "disabled", "rule_based"):
        return None
    if provider_name == "openai":
        provider = OpenAIProvider()
        if provider.is_configured():
            return provider
        logger.info("OPENAI_API_KEY is not set; using rule-based advisor.")
        return None
    logger.warning("Unknown AI_PROVIDER '%s'; using rule-based advisor.", provider_name)
    return None
