import py_compile
import sys

files = [
    'src/noor_foods_api/models.py',
    'src/noor_foods_api/crud.py', 
    'src/noor_foods_api/main.py',
    'src/noor_foods_api/routers/categories.py',
    'src/noor_foods_api/routers/products.py',
    'src/noor_foods_api/routers/orders.py',
    'alembic/versions/a1b2c3d4e5f6_add_soft_delete_to_categories_products_orders.py'
]

errors = []
for f in files:
    try:
        py_compile.compile(f, doraise=True)
        print(f"OK: {f}")
    except py_compile.PyCompileError as e:
        print(f"ERROR: {f}")
        print(f"  {e}")
        errors.append(f)

if errors:
    print(f"\nFailed files: {errors}")
    sys.exit(1)
else:
    print("\nAll files compiled successfully!")
    sys.exit(0)