const API_URL = "http://127.0.0.1:8000";
const LOW_STOCK = 50;
const PRODUCTS_PER_PAGE = 12;
const ORDERS_PER_PAGE = 10;


// ---------- Shared helpers ----------

function esc(text) {
  const div = document.createElement("div");
  div.textContent = text ?? "";
  return div.innerHTML.replaceAll('"', "&quot;");
}

function price(value) {
  return "Rs " + Number(value).toLocaleString("en-PK", {
    maximumFractionDigits: 2
  });
}

function stockText(product) {
  if (product.is_discontinued) {
    return "Discontinued";
  } else if (product.stock_quantity === 0) {
    return "Out of stock";
  } else if (product.stock_quantity < LOW_STOCK) {
    return `Only ${product.stock_quantity} left`;
  } else {
    return "In stock";
  }
}

function statusLabel(status) {
  const text = String(status || "").replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function imgTag(url, alt, className) {
  if (!url) return "";

  return `
    <img
      class="${className}"
      src="${esc(url)}"
      alt="${esc(alt)}"
      loading="lazy"
      onerror="this.remove()"
    >
  `;
}

function showError(selector, message) {
  const list = document.querySelector(selector);

  if (!list) return;

  list.innerHTML = `
    <li class="w-full rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-400">
      ${esc(message)}
    </li>
  `;
}


// ---------- Toast notifications ----------

function showToast(message, type = "info", duration = 4000) {
  const container = document.querySelector("#toast-container");

  if (!container) {
    // Fallback if the container is missing from the page.
    console.warn("Toast container not found, falling back to alert.");
    alert(message);
    return;
  }

  const icons = {
    success: `<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
    error: `<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
    info: `<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`
  };

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    ${icons[type] || icons.info}
    <span>${esc(message)}</span>
    <button class="toast-close" aria-label="Close">&times;</button>
  `;

  container.appendChild(toast);

  const removeToast = () => {
    toast.classList.add("toast-out");
    toast.addEventListener("transitionend", () => toast.remove(), { once: true });
    // Safety fallback in case transitionend never fires.
    setTimeout(() => { if (toast.parentNode) toast.remove(); }, 500);
  };

  toast.querySelector(".toast-close").addEventListener("click", removeToast);

  if (duration > 0) {
    setTimeout(removeToast, duration);
  }
}


// ---------- Confirm modal (replaces native confirm) ----------

function showConfirm(message) {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.innerHTML = `
      <div class="modal-box">
        <p class="text-base text-gray-200">${esc(message)}</p>
        <div class="mt-6 flex justify-end gap-3">
          <button data-action="cancel" class="btn-secondary btn-sm">Cancel</button>
          <button data-action="confirm" class="btn-primary btn-sm" style="background-color:#ef4444;color:#fff;">Delete</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const close = (result) => {
      overlay.remove();
      resolve(result);
    };

    overlay.querySelector('[data-action="cancel"]').addEventListener("click", () => close(false));
    overlay.querySelector('[data-action="confirm"]').addEventListener("click", () => close(true));
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) close(false);
    });
  });
}


// ---------- Categories page ----------

let categories = [];
let categoryProducts = [];

function categoryCard(category, products) {
  const count = products.filter(
    (product) => product.category_id === category.category_id
  ).length;

  return `
    <li class="min-w-0 flex-1 basis-[220px] rounded-xl border border-gray-700 bg-[#2a2a2a] p-4 transition duration-150 hover:-translate-y-0.5 hover:border-gray-600">

      ${imgTag(
        category.image_url,
        category.name,
        "mb-3 block h-[120px] w-full rounded-lg bg-[#1a1a1a] object-cover"
      )}

      <h3 class="mb-2 text-lg font-semibold text-white">
        ${esc(category.name)}
      </h3>

      <p class="m-0 text-sm text-gray-400">
        ${count} items
      </p>

      <div class="mt-4 flex items-center gap-2">
        <button
          type="button"
          data-action="delete-category"
          data-category-id="${category.category_id}"
          data-category-name="${esc(category.name)}"
          class="rounded-lg p-2 text-red-400 hover:bg-red-500/10"
          title="Move to trash"
          aria-label="Move ${esc(category.name)} to trash"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="size-5"
          >
            <path d="M3 6h18" />
            <path d="M8 6V4h8v2" />
            <path d="m19 6-1 14H6L5 6" />
            <path d="M10 11v5M14 11v5" />
          </svg>
        </button>
      </div>

    </li>
  `;
}


function showCategories(products) {
  const list = document.querySelector("#category-list");

  if (!list) return;

  const searchSelect = document.querySelector("#category-search");
  const selectedCategory = searchSelect ? searchSelect.value : "";

  const visibleCategories = selectedCategory
    ? categories.filter(
        (category) => String(category.category_id) === selectedCategory
      )
    : categories;

  if (!visibleCategories.length) {
    list.innerHTML = `
      <li class="w-full rounded-xl border border-gray-700 bg-[#2a2a2a] p-4 text-gray-400">
        No categories found.
      </li>
    `;
    return;
  }

  list.innerHTML = visibleCategories.map(
    (category) => categoryCard(category, products)
  ).join("");
}


function updateCategoryDropdown() {
  const searchSelect = document.querySelector("#category-search");

  if (!searchSelect) return;

  const selectedValue = searchSelect.value;

  const options = categories.map((category) => `
    <option value="${esc(category.category_id)}">
      ${esc(category.name)}
    </option>
  `).join("");

  searchSelect.innerHTML =
    '<option value="">All categories</option>' + options;

  if (
    categories.some(
      (category) => String(category.category_id) === selectedValue
    )
  ) {
    searchSelect.value = selectedValue;
  }
}


async function loadCategoryPage() {
  try {
    const [categoriesResponse, productsResponse] = await Promise.all([
      fetch(`${API_URL}/categories`),
      fetch(`${API_URL}/products?limit=100`)
    ]);

    if (!categoriesResponse.ok || !productsResponse.ok) {
      throw new Error("Failed to fetch categories or products");
    }

    const [categoryData, products] = await Promise.all([
      categoriesResponse.json(),
      productsResponse.json()
    ]);

    categories = categoryData;
    categoryProducts = products;

    updateCategoryDropdown();
    showCategories(categoryProducts);

  } catch (error) {
    console.error("Couldn't load categories.", error);
    showError("#category-list", "Couldn't load categories.");
  }
}


// ---------- Add category ----------

const addCategoryForm = document.querySelector("#add-category-form");
// The HTML uses id="category-message"; also accept the old id.
const categoryMessage =
  document.querySelector("#category-message") ||
  document.querySelector("#add-category-message");
const categorySubmitButton = document.querySelector("#category-submit-button");

if (addCategoryForm) {

  addCategoryForm.addEventListener("submit", async (event) => {

    event.preventDefault();

    const data = new FormData(addCategoryForm);

    // The form may not have every field, so read them safely.
    const category = {
      name: (data.get("name") || "").trim(),
      description: (data.get("description") || "").trim() || null,
      image_url: (data.get("image_url") || "").trim() || null
    };

    categorySubmitButton.disabled = true;
    categorySubmitButton.textContent = "Adding...";

    categoryMessage.textContent = "";
    categoryMessage.className = "text-sm";

    try {

      const response = await fetch(`${API_URL}/categories`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(category)
      });

      if (!response.ok) {
        throw new Error(await readApiError(response));
      }

      addCategoryForm.reset();

      categoryMessage.textContent = "Category added successfully.";
      categoryMessage.className = "text-sm text-green-400";

      await loadCategoryPage();

    } catch (error) {

      console.error("Couldn't add category.", error);

      categoryMessage.textContent = `Couldn't add category: ${error.message}`;
      categoryMessage.className = "text-sm text-red-400";

    } finally {

      categorySubmitButton.disabled = false;
      categorySubmitButton.textContent = "Add category";

    }

  });

}


// ---------- Category dropdown filtering ----------

const categorySearch = document.querySelector("#category-search");

if (categorySearch) {
  categorySearch.addEventListener("change", () => {
    showCategories(categoryProducts);
  });
}


// ---------- Load categories (products page dropdowns) ----------

async function loadCategories() {
  try {
    const response = await fetch(`${API_URL}/categories`);

    if (!response.ok) {
      throw new Error(`The API answered ${response.status}`);
    }

    categories = await response.json();

    const searchSelect = document.querySelector("#filter-category");
    const productSelect = document.querySelector("#product-category");

    const options = categories.map((category) => `
      <option value="${esc(category.category_id)}">
        ${esc(category.name)}
      </option>
    `).join("");

    if (searchSelect) {
      searchSelect.innerHTML =
        '<option value="">All categories</option>' + options;
    }

    if (productSelect) {
      productSelect.innerHTML =
        '<option value="">Select category</option>' + options;
    }

  } catch (error) {
    // Don't let a categories failure stop the products from loading.
    console.error("Couldn't load categories.", error);
  }
}


// ---------- Pagination helper ----------

function renderPagination(containerSelector, currentPage, totalPages, onPageChange) {
  const container = document.querySelector(containerSelector);
  if (!container) return;

  if (totalPages <= 1) {
    container.innerHTML = "";
    return;
  }

  let pagesHTML = "";

  // Previous button
  pagesHTML += `
    <button
      data-page="${currentPage - 1}"
      class="pagination-btn ${currentPage === 1 ? "opacity-40 cursor-not-allowed" : "hover:bg-[#3a3a3a]"}"
      ${currentPage === 1 ? "disabled" : ""}
    >
      <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
    </button>
  `;

  // Page number buttons
  const maxVisible = 5;
  let startPage = Math.max(1, currentPage - Math.floor(maxVisible / 2));
  let endPage = Math.min(totalPages, startPage + maxVisible - 1);
  if (endPage - startPage + 1 < maxVisible) {
    startPage = Math.max(1, endPage - maxVisible + 1);
  }

  if (startPage > 1) {
    pagesHTML += `<button data-page="1" class="pagination-btn hover:bg-[#3a3a3a]">1</button>`;
    if (startPage > 2) {
      pagesHTML += `<span class="px-2 text-gray-500 select-none">...</span>`;
    }
  }

  for (let i = startPage; i <= endPage; i++) {
    const isActive = i === currentPage;
    pagesHTML += `
      <button
        data-page="${i}"
        class="pagination-btn ${isActive ? "accent-bg font-bold" : "hover:bg-[#3a3a3a]"}"
      >
        ${i}
      </button>
    `;
  }

  if (endPage < totalPages) {
    if (endPage < totalPages - 1) {
      pagesHTML += `<span class="px-2 text-gray-500 select-none">...</span>`;
    }
    pagesHTML += `<button data-page="${totalPages}" class="pagination-btn hover:bg-[#3a3a3a]">${totalPages}</button>`;
  }

  // Next button
  pagesHTML += `
    <button
      data-page="${currentPage + 1}"
      class="pagination-btn ${currentPage === totalPages ? "opacity-40 cursor-not-allowed" : "hover:bg-[#3a3a3a]"}"
      ${currentPage === totalPages ? "disabled" : ""}
    >
      <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
    </button>
  `;

  container.innerHTML = `
    <div class="flex items-center justify-center gap-1">
      ${pagesHTML}
    </div>
    <p class="mt-2 text-center text-xs text-gray-500">Page ${currentPage} of ${totalPages}</p>
  `;

  container.querySelectorAll(".pagination-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const page = Number(btn.dataset.page);
      if (page >= 1 && page <= totalPages && page !== currentPage) {
        onPageChange(page);
      }
    });
  });
}


// ---------- Load products ----------

let currentProductParams = new URLSearchParams();
let currentProductPage = 1;
let allFilteredProducts = [];

async function loadProducts(params = new URLSearchParams(), page = 1) {
  currentProductParams = new URLSearchParams(params);
  currentProductPage = page;

  // Fetch all matching products (up to 100) and paginate client-side.
  const fetchParams = new URLSearchParams(params);
  fetchParams.set("limit", "100");

  try {
    const response = await fetch(`${API_URL}/products?${fetchParams}`);

    if (!response.ok) {
      throw new Error(`The API answered ${response.status}`);
    }

    allFilteredProducts = await response.json();

    const totalPages = Math.max(1, Math.ceil(allFilteredProducts.length / PRODUCTS_PER_PAGE));

    // Clamp page
    if (currentProductPage > totalPages) currentProductPage = totalPages;
    if (currentProductPage < 1) currentProductPage = 1;

    const start = (currentProductPage - 1) * PRODUCTS_PER_PAGE;
    const pageProducts = allFilteredProducts.slice(start, start + PRODUCTS_PER_PAGE);

    showProducts(pageProducts);

    renderPagination("#product-pagination", currentProductPage, totalPages, (newPage) => {
      loadProducts(new URLSearchParams(currentProductParams), newPage);
    });

  } catch (error) {
    console.error("Couldn't load products.", error);

    showError(
      "#product-list",
      "Couldn't load products. Check that your backend is running."
    );
  }
}


// ---------- Add, update and delete products ----------

let editingProductId = null;

const addProductForm = document.querySelector("#add-product-form");
const productFormTitle = document.querySelector("#product-form-title");
const productSubmitButton = document.querySelector("#product-submit-button");
const cancelUpdateButton = document.querySelector("#cancel-update-button");
const productMessage = document.querySelector("#add-product-message");

function resetProductForm() {
  if (!addProductForm) return;

  addProductForm.reset();

  editingProductId = null;

  if (productFormTitle) {
    productFormTitle.textContent = "Add product";
  }

  if (productSubmitButton) {
    productSubmitButton.textContent = "Add product";
  }

  if (cancelUpdateButton) {
    cancelUpdateButton.classList.add("hidden");
  }
}


// ---------- Product card ----------

function productCard(product) {
  const category = categories.find(
    (item) => item.category_id === product.category_id
  );

  const text = stockText(product);

  const stockClasses = text === "In stock"
    ? "text-gray-400"
    : "font-medium text-amber-400";

  return `
    <li class="min-w-0 flex-1 basis-[220px] rounded-xl border border-gray-700 bg-[#2a2a2a] p-4 transition duration-150 hover:-translate-y-0.5 hover:border-gray-600">

      ${category ? imgTag(
        category.image_url,
        category.name,
        "mb-3 block h-[120px] w-full rounded-lg bg-[#1a1a1a] object-cover"
      ) : ""}

      <h3 class="mb-2 text-lg font-semibold text-white">
        ${esc(product.name)}
      </h3>

      <p class="m-0 text-xl font-bold text-white">
        ${price(product.unit_price)}
      </p>

      <p class="mt-1 text-sm ${stockClasses}">
        ${esc(text)}
      </p>

      <div class="mt-4 flex items-center gap-2">

        <button
          type="button"
          data-action="edit"
          data-product-id="${product.product_id}"
          class="rounded-lg bg-[#3a3a3a] px-3 py-2 text-sm font-medium text-white hover:bg-[#4a4a4a]"
        >
          Edit
        </button>

        <button
          type="button"
          data-action="delete"
          data-product-id="${product.product_id}"
          class="rounded-lg p-2 text-red-400 hover:bg-red-500/10"
          title="Delete product"
          aria-label="Delete ${esc(product.name)}"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="size-5"
          >
            <path d="M3 6h18" />
            <path d="M8 6V4h8v2" />
            <path d="m19 6-1 14H6L5 6" />
            <path d="M10 11v5M14 11v5" />
          </svg>
        </button>

      </div>

    </li>
  `;
}


function showProducts(products) {
  const list = document.querySelector("#product-list");

  if (!list) return;

  if (!products.length) {
    list.innerHTML = `
      <li class="w-full rounded-xl border border-gray-700 bg-[#2a2a2a] p-4 text-gray-400">
        No products found.
      </li>
    `;
    return;
  }

  list.innerHTML = products.map(productCard).join("");
}


// ---------- Edit product ----------

async function editProduct(productId) {
  try {
    const response = await fetch(`${API_URL}/products/${productId}`);

    if (!response.ok) {
      throw new Error(`The API answered ${response.status}`);
    }

    const product = await response.json();
    const form = addProductForm;

    form.elements.name.value = product.name ?? "";
    form.elements.sku.value = product.sku ?? "";
    form.elements.category_id.value = product.category_id ?? "";
    form.elements.supplier_id.value = product.supplier_id ?? "";
    form.elements.unit_price.value = product.unit_price ?? "";
    form.elements.stock_quantity.value = product.stock_quantity ?? 0;

    form.elements.is_discontinued.checked =
      Boolean(product.is_discontinued);

    editingProductId = productId;

    productFormTitle.textContent = "Update product";
    productSubmitButton.textContent = "Save changes";

    cancelUpdateButton.classList.remove("hidden");

    productMessage.textContent = "";
    productMessage.className = "text-sm";

    form.scrollIntoView({
      behavior: "smooth",
      block: "center"
    });

  } catch (error) {
    console.error("Couldn't load product for editing.", error);
    showToast("Couldn't load this product.", "error");
  }
}


// ---------- Delete product ----------

async function deleteProduct(productId) {
  const confirmed = await showConfirm("Are you sure you want to delete this product?");

  if (!confirmed) {
    return;
  }

  try {
    const response = await fetch(
      `${API_URL}/products/${productId}`,
      { method: "DELETE" }
    );

    if (!response.ok) {
      throw new Error(await readApiError(response));
    }

    showToast("Product deleted successfully.", "success");

    await loadProducts(new URLSearchParams(currentProductParams));

  } catch (error) {
    console.error("Couldn't delete product.", error);
    showToast(`Couldn't delete product: ${error.message}`, "error");
  }
}


// ---------- Soft delete category (send to trash) ----------

async function softDeleteCategory(categoryId, categoryName) {
  const confirmed = await showConfirm(
    `Are you sure you want to move "${categoryName}" to trash? Its products will also be moved.`
  );

  if (!confirmed) {
    return;
  }

  try {
    const response = await fetch(
      `${API_URL}/categories/${categoryId}`,
      { method: "DELETE" }
    );

    if (!response.ok) {
      throw new Error(await readApiError(response));
    }

    showToast("Category moved to trash.", "success");

    // Refresh the category list
    await loadCategoryPage();

    // Update the trash badge
    // await loadTrashCounts();

  } catch (error) {
    console.error("Couldn't delete category.", error);
    showToast(`Couldn't delete category: ${error.message}`, "error");
  }
}


// ---------- Category list click handler for delete ----------

const categoryList = document.querySelector("#category-list");

if (categoryList) {
  categoryList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action='delete-category']");

    if (!button) return;

    const categoryId = button.dataset.categoryId;
    const categoryName = button.dataset.categoryName || "this category";

    softDeleteCategory(categoryId, categoryName);
  });
}


// ---------- Add and update product form submission ----------

if (addProductForm) {

  addProductForm.addEventListener("submit", async (event) => {

    event.preventDefault();

    const data = new FormData(addProductForm);

    const product = {
      name: data.get("name").trim(),
      sku: data.get("sku").trim(),
      category_id: Number(data.get("category_id")),
      supplier_id: Number(data.get("supplier_id")),
      unit_price: Number(data.get("unit_price")),
      stock_quantity: Number(data.get("stock_quantity")),
      is_discontinued: data.get("is_discontinued") === "on"
    };

    const isEditing = editingProductId !== null;

    const url = isEditing
      ? `${API_URL}/products/${editingProductId}`
      : `${API_URL}/products`;

    try {
      const response = await fetch(url, {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(product)
      });

      if (!response.ok) {
        throw new Error(await readApiError(response));
      }

      resetProductForm();

      productMessage.textContent = isEditing
        ? "Product updated successfully."
        : "Product added successfully.";

      productMessage.className = "text-sm text-green-400";

      await loadProducts(new URLSearchParams(currentProductParams));

    } catch (error) {
      console.error("Couldn't save product.", error);

      productMessage.textContent = `Couldn't save product: ${error.message}`;

      productMessage.className = "text-sm text-red-400";
    }

  });

}


// ---------- Cancel product update ----------

if (cancelUpdateButton) {

  cancelUpdateButton.addEventListener("click", () => {
    resetProductForm();
    productMessage.textContent = "";
  });

}


// ---------- Product edit and delete button clicks ----------

const productList = document.querySelector("#product-list");

if (productList) {

  productList.addEventListener("click", (event) => {

    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const productId = button.dataset.productId;

    if (button.dataset.action === "edit") {
      editProduct(productId);
    } else if (button.dataset.action === "delete") {
      deleteProduct(productId);
    }

  });

}


// ---------- Initialize products page ----------

async function initProducts() {
  await loadCategories();
  await loadProducts();
}


// ---------- Product search form ----------

const searchForm = document.querySelector("#search-form");

if (searchForm) {

  searchForm.addEventListener("submit", (event) => {

    event.preventDefault();

    const data = new FormData(searchForm);

    const params = new URLSearchParams();

    const search = data.get("search").trim();

    if (search) {
      params.set("search", search);
    }

    if (data.get("category_id")) {
      params.set("category_id", data.get("category_id"));
    }

    if (data.get("in_stock")) {
      params.set("in_stock", "true");
    }

    loadProducts(params);

  });

}


// ---------- Orders page ----------

let currentOrderParams = new URLSearchParams();

const orderFilterForm = document.querySelector("#order-filter-form");
const orderList = document.querySelector("#order-list");


function badgeClasses(status) {

  const common =
    "inline-flex w-fit items-center rounded-full px-3 py-1 text-xs font-semibold";

  const styles = {
    delivered: "bg-green-500/20 text-green-400",
    pending: "bg-amber-500/20 text-amber-400",
    accepted: "bg-blue-500/20 text-blue-400",
    confirmed: "bg-blue-500/20 text-blue-400",
    picked_up: "bg-violet-500/20 text-violet-400",
    out_for_delivery: "bg-violet-500/20 text-violet-400",
    cancelled: "bg-red-500/20 text-red-400"
  };

  return `${common} ${styles[status] || "bg-gray-500/20 text-gray-400"}`;
}


// Reads the error message the API sent back, if there is one.
async function readApiError(response) {
  let message = `The API answered ${response.status}`;

  try {
    const errorData = await response.json();

    message = Array.isArray(errorData.detail)
      ? errorData.detail.map((item) => item.msg).join(", ")
      : (errorData.detail || message);

  } catch (_) {
    // The response may not contain JSON.
  }

  return message;
}


// ---------- Order row (table) ----------

function orderRow(order) {

  const total =
    Number(order.items_total || 0) +
    Number(order.delivery_fee || 0);

  const details = order.items
    ? order.items.map((item) =>
        `${item.product_name} × ${item.quantity}`
      ).join(", ")
    : "—";

  return `
    <tr class="border-b border-gray-800 transition-colors hover:bg-[#1f1f1f]">
      <td class="px-6 py-4">
        <span class="font-semibold text-white">#${esc(order.order_id)}</span>
      </td>
      <td class="px-6 py-4">
        <span class="text-sm text-gray-300">${esc(order.customer_name || "—")}</span>
      </td>
      <td class="px-6 py-4">
        <span class="text-sm text-gray-400 break-words max-w-xs inline-block">${esc(details)}</span>
      </td>
      <td class="px-6 py-4">
        <span class="font-semibold text-white">${price(total)}</span>
      </td>
      <td class="px-6 py-4">
        <span class="${badgeClasses(order.status)}">
          ${esc(statusLabel(order.status))}
        </span>
      </td>
    </tr>
  `;
}


function showOrders(orders) {

  if (!orderList) return;

  if (!orders.length) {
    orderList.innerHTML = `
      <tr>
        <td colspan="5" class="px-6 py-8 text-center text-gray-500">
          No orders found.
        </td>
      </tr>
    `;
    return;
  }

  orderList.innerHTML = orders.map(orderRow).join("");

}


// ---------- Load orders ----------

let currentOrderPage = 1;
let allFilteredOrders = [];

async function loadOrders(params = new URLSearchParams(), page = 1) {

  currentOrderParams = new URLSearchParams(params);
  currentOrderPage = page;

  // Fetch all matching orders (up to 100) and paginate client-side.
  const fetchParams = new URLSearchParams(params);
  fetchParams.set("limit", "100");

  try {

    const response = await fetch(`${API_URL}/orders?${fetchParams}`);

    if (!response.ok) {
      throw new Error(`The API answered ${response.status}`);
    }

    const orderSummaries = await response.json();

    // Load every order's details at the same time.
    allFilteredOrders = await Promise.all(
      orderSummaries.map(async (summary) => {
        const detailResponse = await fetch(
          `${API_URL}/orders/${summary.order_id}`
        );

        return detailResponse.ok ? detailResponse.json() : summary;
      })
    );

    const totalPages = Math.max(1, Math.ceil(allFilteredOrders.length / ORDERS_PER_PAGE));

    // Clamp page
    if (currentOrderPage > totalPages) currentOrderPage = totalPages;
    if (currentOrderPage < 1) currentOrderPage = 1;

    const start = (currentOrderPage - 1) * ORDERS_PER_PAGE;
    const pageOrders = allFilteredOrders.slice(start, start + ORDERS_PER_PAGE);

    showOrders(pageOrders);

    renderPagination("#order-pagination", currentOrderPage, totalPages, (newPage) => {
      loadOrders(new URLSearchParams(currentOrderParams), newPage);
    });

  } catch (error) {

    console.error("Couldn't load orders.", error);

    showError(
      "#order-list",
      "Couldn't load orders. Check that your backend is running."
    );

  }

}


// ---------- Order status filter ----------

if (orderFilterForm) {

  orderFilterForm.addEventListener("submit", (event) => {

    event.preventDefault();

    const data = new FormData(orderFilterForm);

    const params = new URLSearchParams();

    if (data.get("status")) {
      params.set("status", data.get("status"));
    }

    loadOrders(params);

  });

}


// ---------- Initialize orders page ----------

async function initOrders() {
  await loadOrders();
}


// ---------- Trash page ----------

const trashProductsList = document.querySelector("#trash-products-list");
const trashCategoriesList = document.querySelector("#trash-categories-list");
const trashOrdersList = document.querySelector("#trash-orders-list");
// const trashBadge = document.querySelector("#trash-badge");

function formatDeletedAt(dateString) {
  if (!dateString) return "";
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins} min ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? "s" : ""} ago`;
  return date.toLocaleDateString();
}

// async function loadTrashCounts() {
//   try {
//     const [products, categories, orders] = await Promise.all([
//       fetch(`${API_URL}/products?deleted=true&limit=1000`).then(r => r.ok ? r.json() : []),
//       fetch(`${API_URL}/categories?deleted=true`).then(r => r.ok ? r.json() : []),
//       fetch(`${API_URL}/orders?deleted=true&limit=1000`).then(r => r.ok ? r.json() : []),
//     ]);
//     const total = products.length + categories.length + orders.length;
//     if (trashBadge && total > 0) {
//       trashBadge.textContent = total;
//       trashBadge.classList.remove("hidden");
//     }
//     return { products, categories, orders };
//   } catch (error) {
//     console.error("Couldn't load trash counts.", error);
//     return { products: [], categories: [], orders: [] };
//   }
// }

async function loadTrashProducts() {
  if (!trashProductsList) return;
  trashProductsList.innerHTML = '<li class="px-6 py-8 text-center text-gray-500">Loading...</li>';
  try {
    const response = await fetch(`${API_URL}/products?deleted=true&limit=1000`);
    if (!response.ok) throw new Error("Failed to load");
    const products = await response.json();
    if (products.length === 0) {
      trashProductsList.innerHTML = '<li class="px-6 py-8 text-center text-gray-500">Trash is empty</li>';
      return;
    }
    trashProductsList.innerHTML = products.map(p => `
      <li class="flex items-center justify-between px-6 py-4">
        <div>
          <p class="font-medium text-white">${esc(p.name)}</p>
          <p class="text-sm text-gray-400">SKU: ${esc(p.sku)} · Deleted ${formatDeletedAt(p.deleted_at)}</p>
        </div>
        <div class="flex gap-2">
          <button class="btn-restore" onclick="restoreProduct(${p.product_id})">Restore</button>
          <button class="btn-danger" onclick="confirmPurgeProduct(${p.product_id}, '${esc(p.name)}')">Delete forever</button>
        </div>
      </li>
    `).join("");
  } catch (error) {
    trashProductsList.innerHTML = '<li class="px-6 py-8 text-center text-red-400">Couldn\'t load deleted products.</li>';
  }
}

async function loadTrashCategories() {
  if (!trashCategoriesList) return;
  trashCategoriesList.innerHTML = '<li class="px-6 py-8 text-center text-gray-500">Loading...</li>';
  try {
    const response = await fetch(`${API_URL}/categories?deleted=true`);
    if (!response.ok) throw new Error("Failed to load");
    const categories = await response.json();
    if (categories.length === 0) {
      trashCategoriesList.innerHTML = '<li class="px-6 py-8 text-center text-gray-500">Trash is empty</li>';
      return;
    }
    trashCategoriesList.innerHTML = categories.map(c => `
      <li class="flex items-center justify-between px-6 py-4">
        <div>
          <p class="font-medium text-white">${esc(c.name)}</p>
          <p class="text-sm text-gray-400">Deleted ${formatDeletedAt(c.deleted_at)}</p>
        </div>
        <div class="flex gap-2">
          <button class="btn-restore" onclick="restoreCategory(${c.category_id})">Restore</button>
          <button class="btn-danger" onclick="confirmPurgeCategory(${c.category_id}, '${esc(c.name)}')">Delete forever</button>
        </div>
      </li>
    `).join("");
  } catch (error) {
    trashCategoriesList.innerHTML = '<li class="px-6 py-8 text-center text-red-400">Couldn\'t load deleted categories.</li>';
  }
}

async function loadTrashOrders() {
  if (!trashOrdersList) return;
  trashOrdersList.innerHTML = '<li class="px-6 py-8 text-center text-gray-500">Loading...</li>';
  try {
    const response = await fetch(`${API_URL}/orders?deleted=true&limit=1000`);
    if (!response.ok) throw new Error("Failed to load");
    const orders = await response.json();
    if (orders.length === 0) {
      trashOrdersList.innerHTML = '<li class="px-6 py-8 text-center text-gray-500">Trash is empty</li>';
      return;
    }
    trashOrdersList.innerHTML = orders.map(o => `
      <li class="flex items-center justify-between px-6 py-4">
        <div>
          <p class="font-medium text-white">Order #${o.order_id} - ${esc(o.customer_name)}</p>
          <p class="text-sm text-gray-400">${o.status} · Deleted ${formatDeletedAt(o.deleted_at)}</p>
        </div>
        <div class="flex gap-2">
          <button class="btn-restore" onclick="restoreOrder(${o.order_id})">Restore</button>
          <button class="btn-danger" onclick="confirmPurgeOrder(${o.order_id})">Delete forever</button>
        </div>
      </li>
    `).join("");
  } catch (error) {
    trashOrdersList.innerHTML = '<li class="px-6 py-8 text-center text-red-400">Couldn\'t load deleted orders.</li>';
  }
}

async function restoreProduct(id) {
  try {
    const response = await fetch(`${API_URL}/products/${id}/restore`, { method: "POST" });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.detail || "Failed to restore");
    }
    showToast("Product restored successfully!", "success");
    loadTrashProducts();
    // loadTrashCounts();
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function restoreCategory(id) {
  try {
    const response = await fetch(`${API_URL}/categories/${id}/restore`, { method: "POST" });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.detail || "Failed to restore");
    }
    showToast("Category and its products restored!", "success");
    loadTrashCategories();
    loadTrashProducts();
    // loadTrashCounts();
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function restoreOrder(id) {
  try {
    const response = await fetch(`${API_URL}/orders/${id}/restore`, { method: "POST" });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.detail || "Failed to restore");
    }
    showToast("Order restored successfully!", "success");
    loadTrashOrders();
    // loadTrashCounts();
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function purgeProduct(id) {
  try {
    const response = await fetch(`${API_URL}/products/${id}/purge`, { method: "DELETE" });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.detail || "Failed to delete");
    }
    showToast("Product permanently deleted.", "success");
    loadTrashProducts();
    // loadTrashCounts();
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function purgeCategory(id) {
  try {
    const response = await fetch(`${API_URL}/categories/${id}/purge`, { method: "DELETE" });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.detail || "Failed to delete");
    }
    showToast("Category permanently deleted.", "success");
    loadTrashCategories();
    // loadTrashCounts();
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function purgeOrder(id) {
  try {
    const response = await fetch(`${API_URL}/orders/${id}/purge`, { method: "DELETE" });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.detail || "Failed to delete");
    }
    showToast("Order permanently deleted.", "success");
    loadTrashOrders();
    // loadTrashCounts();
  } catch (error) {
    showToast(error.message, "error");
  }
}

function confirmPurgeProduct(id, name) {
  showConfirmModal(
    "Delete forever?",
    `Are you sure you want to permanently delete "${name}"? This cannot be undone.`,
    () => purgeProduct(id)
  );
}

function confirmPurgeCategory(id, name) {
  showConfirmModal(
    "Delete forever?",
    `Are you sure you want to permanently delete category "${name}"? This cannot be undone.`,
    () => purgeCategory(id)
  );
}

function confirmPurgeOrder(id) {
  showConfirmModal(
    "Delete forever?",
    `Are you sure you want to permanently delete order #${id}? This cannot be undone.`,
    () => purgeOrder(id)
  );
}

function showConfirmModal(title, message, onConfirm) {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal-box">
      <h3 class="text-lg font-bold text-white">${title}</h3>
      <p class="mt-2 text-gray-400">${message}</p>
      <div class="mt-6 flex justify-end gap-3">
        <button class="btn-secondary btn-sm cancel-btn">Cancel</button>
        <button class="btn-danger confirm-btn" style="background-color: #dc2626; color: white;">Delete</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  overlay.querySelector(".cancel-btn").addEventListener("click", () => {
    overlay.remove();
  });
  overlay.querySelector(".confirm-btn").addEventListener("click", () => {
    overlay.remove();
    onConfirm();
  });
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) overlay.remove();
  });
}

async function initTrash() {
  // Set up tab switching
  const tabButtons = document.querySelectorAll(".tab-btn");
  const tabContents = document.querySelectorAll(".tab-content");

  tabButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.tab;
      tabButtons.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      tabContents.forEach(c => c.classList.add("hidden"));
      document.getElementById(`${tab}-tab`).classList.remove("hidden");

      // Load data for the selected tab
      if (tab === "products") loadTrashProducts();
      else if (tab === "categories") loadTrashCategories();
      else if (tab === "orders") loadTrashOrders();
    });
  });

  // Load initial data
  // loadTrashCounts();
  loadTrashProducts();
}

// ---------- Page startup ----------

async function init() {

  if (document.querySelector("#category-list")) {

    await loadCategoryPage();

  } else if (document.querySelector("#product-list")) {

    await initProducts();

  } else if (document.querySelector("#order-list")) {

    await initOrders();

  } else if (document.querySelector("#trash-products-list")) {

    await initTrash();

  }

}

init();
