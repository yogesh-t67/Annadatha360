from app.models.advisory import Advisory
from app.models.ai import AiUsage, ChatMessage, ChatThread, ConversationDay, FarmerMemory
from app.models.auth import OtpChallenge, RefreshToken
from app.models.crop import Crop
from app.models.crop_history import CropRecord, FarmerPhoto
from app.models.diagnosis import Diagnosis
from app.models.farm import CropPlan, HarvestRecord, PlanTask
from app.models.farmer import Farmer
from app.models.field import Field
from app.models.market import MarketPrice
from app.models.scheme import Scheme
from app.models.services import LabourRequirement, ServiceBooking, ServiceOffering, ServiceProvider
from app.models.shop import CartItem, Order, OrderItem, Product, ProductCategory
from app.models.staff import AuditLog, Staff
from app.modules.catalog.models import CatalogListing, CatalogListingArea, CatalogVariant  # noqa: F401
from app.modules.croprules.models import AgroProduct, CropTip, ProductCropUse  # noqa: F401
from app.modules.documents.models import ErpDocument  # noqa: F401  (registered here like the ERP tables below)
from app.modules.farmers_admin.models import FarmerImport, VillageContact  # noqa: F401
from app.modules.iam.models import (  # noqa: F401  (ERP tables, registered here so every table is on Base.metadata)
    ErpBackupCode,
    ErpLoginAttempt,
    ErpSession,
    ErpUser,
    ErpUserRole,
    ErpUserToken,
    ErpVendorMember,
)
from app.modules.idverify.models import IdRecord  # noqa: F401
from app.modules.mart.models import MartCartItem  # noqa: F401
from app.modules.produce.models import ProduceListing, ProduceOffer  # noqa: F401
from app.modules.promotions.models import Promotion, PromotionPayment, PromotionRate  # noqa: F401
from app.modules.vendors.models import (  # noqa: F401
    Vendor,
    VendorBankAccount,
    VendorCapability,
    VendorLicence,
    VendorNote,
    VendorServiceArea,
    VendorStatusHistory,
    VendorVerification,
)

__all__ = [
    "Advisory",
    "AiUsage",
    "AuditLog",
    "CartItem",
    "ChatMessage",
    "ChatThread",
    "ConversationDay",
    "Crop",
    "CropPlan",
    "CropRecord",
    "Diagnosis",
    "Farmer",
    "FarmerMemory",
    "FarmerPhoto",
    "Field",
    "HarvestRecord",
    "LabourRequirement",
    "MarketPrice",
    "Order",
    "OrderItem",
    "OtpChallenge",
    "PlanTask",
    "Product",
    "ProductCategory",
    "RefreshToken",
    "Scheme",
    "ServiceBooking",
    "ServiceOffering",
    "ServiceProvider",
    "Staff",
]
