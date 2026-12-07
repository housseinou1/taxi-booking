#!/usr/bin/env python
"""Test script to verify walking delivery config URL and functionality."""

import os
import sys

# Add the backend to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'backend', 'taxi'))

# Set up Django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'taxi.settings')

import django
django.setup()

from django.urls import reverse, resolve
from django.test import RequestFactory
from deliveries.views import walking_delivery_config

def test_url():
    """Test URL resolution."""
    print("Testing walking_delivery_config URL...")
    try:
        url = reverse('delivery-walking-config')
        print(f"URL: {url}")
        
        # Try to resolve
        match = resolve('/deliveries/walking/config/')
        print(f"Resolved view: {match.func.__name__}")
        print("URL resolution: SUCCESS")
        return True
    except Exception as e:
        print(f"URL error: {e}")
        return False

def test_import():
    """Test view function import."""
    print("\nTesting view function import...")
    try:
        assert walking_delivery_config is not None
        print("Import: SUCCESS")
        return True
    except Exception as e:
        print(f"Import error: {e}")
        return False

if __name__ == '__main__':
    success = test_url() and test_import()
    sys.exit(0 if success else 1)
