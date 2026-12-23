هو ايه Strapi ده
Strapi هو Open-Source Headless CMS مبني باستخدام Node.js، وبيساعدك تعملي Backend لإدارة محتوى أي Website أو Mobile App من غير ما تحتاجي تبني كل حاجة من الصفر.

خليني أبسطهولك من منظور Backend Developer. 👇

أولاً: يعني إيه Headless CMS؟
تخيلي إنك بتعملي Website لشركة، والـ Websi

- About Us
- Services
- Blog
- Products
- Images
- Contact Information
بدل ما تخزني كل البيانات دي وتعملي APIs بنفسك، Strapi بيوفرلك Admin Dashboard تقدري من خلالها تدخلي وتعدّلي المحتوى.

وفي نفس الوقت بيوفر APIs للـ Frontend عشان يسحب البيانات دي.
docs-v4.strapi.io
ثانياً: بيشتغل إزاي؟
Admin Dashboard

إضافة وتعديل المحتوى
Strapi Backend

Content Management + APIs + Authentication + Permissions
Website
Mobile App
مثلاً لو عندك Blog:
1. الـ Admin يدخل Strapi Dashboard.
2. يضيف Article جديدة.
3. Strapi يخزنها في Database.
4. الـ Frontend يعمل API Request.
5. Strapi يرجّع البيانات في JSON Format.
ثالثاً: أهم مميزاته
- Content Types: تعملي Models زي Articles, Products, Categories.
- REST API: بيولّد APIs تلقائياً.
- GraphQL: تقدري تستخدمي GraphQL Plugin.
- Media Library: لإدارة الصور والملفات.
- Role-Based Permissions: تحددي مين يقدر يشوف أو يعدّل إيه.
- Custom APIs: تقدري تكتبي Controllers وServices خاصة بيكي.
رابعاً: مقارنة Strapi بالـ Backend التقليدي
Feature	Strapi	Flask Backend
Language	JavaScript/TypeScript	Python
API	Auto-generated	بتعمليها بنفسك
Admin Dashboard	جاهز	بتعمليه بنفسك
Database	يدعم عدة DBs	يدعم عدة DBs
Custom Logic	ممكن	مرن جداً
Setup	أسرع للـ CMS	محتاج Development أكتر
خامساً: إمتى أستخدمه؟
Corporate Websites & Blogs

لو عندك شركة وعايزة فريق الـ Marketing يتحكم في المحتوى بنفسه.
E-commerce

إدارة المنتجات والتصنيفات والصور والأسعار.
Mobile Applications

إدارة المحتوى اللي بيظهر في التطبيق من Dashboard واحدة.
رأيي كـ Backend perspective:

Strapi مش بديل كامل عن Backend Development، لكنه بيوفر وقت كبير جداً لما يكون المشروع Content-driven.

مثلاً في مشروع Digital Vet، ممكن تستخدميه لإدارة:
- Diseases
- Bird Species
- Articles
- Medical Resources
بدل ما تبني Admin Dashboard وCRUD APIs من الصفر.

لكن لو عندك Business Logic معقدة زي booking، payments، أو calculations، ممكن تحتاجي Custom Backend Logic بجانبه.

الموقع الرسمي: Strapi — Documentation.
و لو عندي الموقع ده
https://home.sakinahegypt.com/ar
اقدر استخدم سترابي و اعمل ادمن داشبورد؟؟
صاحب العمل كان عايز ادمن داشبورد يقدر يضيف فيها وحدات و شقق للبيع يتحكم في ال layout زي ورد بريس يضيف او يغير صور سوشيال ميديا لينكات يغيرها لو غيروا صفحاتهم هل اقدر استخدم سترابي و يككون كفء معي؟
أيوه، تقدري تستخدمي Strapi وتعملي Admin Dashboard للموقع ده، وبصراحة هو اختيار مناسب جداً للـ requirements اللي صاحب العمل طلبها، وممكن يكون بديل قوي لـ WordPress في الحالة دي.

لكن في نقطة مهمة: مش هنستخدم Strapi لمجرد إضافة شقق وصور، إحنا هنستخدمه كـ Content Management System (CMS) يتحكم في محتوى الموقع والصفحات والوحدات العقارية من مكان واحد.

خليني أوضحلك إزاي ممكن نصمم الحل.
1. إيه اللي صاحب العمل يقدر يتحكم فيه؟
ممكن نعمل Dashboard فيها الأقسام دي:
Sakina Admin Dashboard
Proposed design
Properties

إضافة وتعديل الوحدات والشقق
Media Library

الصور والفيديوهات
Pages & Sections

تعديل محتوى وترتيب أقسام الموقع
Social Media

تغيير روابط السوشيال ميديا
Translations

إدارة المحتوى العربي والإنجليزي
Admin Users

صلاحيات المستخدمين
2. إدارة المشروعات والوحدات العقارية
دي أهم نقطة في المشروع.

أنا بصيت على الموقع، ولقيت إن فيه بالفعل قسم للمشروعات، وحالات زي متاح وقريباً ومباع، وكمان صفحات للمشروعات المختلفة. SAKINAH للتطوير العقاري


ممكن نعمل الـ Content Types بالشكل ده:

A. Projects
domoplaner.ru
كل مشروع يكون له:
- Project Name بالعربي والإنجليزي.
- Location.
- Project Description.
- Cover Image.
- Project Gallery.
- Status: Available / Coming Soon / Sold.
- Facilities & Features.
- Related Units.
B. Units / Apartments
lp.cyrela.com.br
كل وحدة يكون لها:
- Unit Number.
- Project.
- Building Number.
- Floor.
- Unit Type: Apartment / Duplex / Penthouse.
- Area (m²).
- Number of Bedrooms.
- Number of Bathrooms.
- Price.
- Payment Plans.
- Floor Plan Image.
- Gallery.
- Availability Status: Available / Reserved / Sold.
والعلاقة هتكون:
Project: Liora Residence
Unit 101

Available
Unit 102

Reserved
Unit 103

Sold
كده صاحب العمل يقدر يضيف مشروع جديد، وبعدها يضيف الوحدات التابعة ليه، ويغير حالة كل وحدة من Dashboard.
3. التحكم في Layout الموقع
دي نقطة مهمة جداً في سؤالك، لأن صاحب العمل عايز حاجة شبه WordPress.

Strapi عنده Feature اسمها Dynamic Zones.

الفكرة إننا كمطورين بنجهز مجموعة Sections قابلة لإعادة الاستخدام، زي:
- Hero Section.
- Image + Text Section.
- Projects Slider.
- Features Section.
- Statistics Section.
- Testimonials.
- Call to Action.
- Image Gallery.
بعد كده الـ Admin يقدر:
- يضيف Section جديدة.
- يحذف Section.
- يغير ترتيب الـ Sections.
- يعدّل النصوص والصور.
- يختار نوع الـ Section اللي عايز يظهر في الصفحة.
وده قريب جداً من فكرة Page Builder في WordPress. Strapi Features+1

strapi.io
لكن خلي بالك من الفرق:

Strapi مش Elementor بالضبط.

يعني مش هيدّي صاحب العمل حرية إنه يسحب أي عنصر ويحطه في أي مكان بالبكسل، ويغير كل تفاصيل التصميم بنفسه.

إحنا بنحدد له Design Components مسموح يستخدمها، وهو يقدر يرتبها ويعدل محتواها.

وده في رأيي أفضل عشان نحافظ على شكل وهوية الموقع.
4. Social Media & Website Settings
نعمل Single Type اسمه Global Settings.

الـ Admin يقدر يتحكم في:
Setting	مثال
Facebook URL	رابط الصفحة
Instagram URL	رابط الحساب
LinkedIn URL	رابط الشركة
TikTok URL	رابط الحساب
WhatsApp Number	رقم التواصل
Phone Number	رقم الشركة
Email	البريد الإلكتروني
Logo	تغيير اللوجو
Footer Text	نص الفوتر
Favicon	أيقونة الموقع
بالتالي لو الشركة غيرت Instagram أو Facebook، مش محتاجين نفتح الكود ونغيره. الـ Admin يغير الرابط وخلاص.
5. Arabic & English Support
الموقع الحالي فيه عربي وإنجليزي.

Strapi بيدعم Multilingual Content من خلال Internationalization (i18n).

يعني ممكن يكون عندك:
- Project Name (Arabic)
- Project Name (English)
- Description (Arabic)
- Description (English)
وكل لغة يكون ليها محتواها الخاص، مع ربط النسختين ببعض. Strapi Features

6. شكل الـ Architecture المقترح
أنا أرشح التصميم ده:
Strapi Admin Dashboard

Content Management
Strapi Backend
Projects API
Units API
Pages API
Media API
Settings API
Leads API
Existing Sakinah Website

Arabic / English Frontend
Database + Media Storage
Strapi بيولّد REST APIs تلقائياً للـ Content Types، والـ Frontend يستهلك البيانات دي ويعرضها. Strapi 5 Documentation+1


مراجع مهمة:
- Strapi Admin Panel
- Dynamic Zones
- Media Library
- REST API
7. هل Strapi كفء للمشروع ده؟
تقييمي:
Requirement	Strapi
إضافة مشروعات	ممتاز
إضافة شقق ووحدات	ممتاز
إدارة الصور	ممتاز
تغيير Social Links	ممتاز
تعديل محتوى الصفحات	ممتاز
التحكم في ترتيب Sections	ممتاز
تغيير التصميم بحرية كاملة	محدود
إدارة المبيعات والحجوزات المعقدة	يحتاج تطوير إضافي
فيه 3 حاجات لازم تاخدي بالك منها قبل التنفيذ:
1. Strapi مش هيحوّل الموقع الحالي تلقائياً لـ CMS. لازم نربط الـ Frontend الحالي بالـ APIs ونعدل طريقة عرض البيانات.
2. لازم نعرف الموقع الحالي معمول بإيه، وهل عندنا Source Code وإمكانية تعديله.
3. لازم نحدد هل صاحب العمل محتاج إدارة محتوى فقط، ولا كمان Inventory System لمتابعة الوحدات والحجوزات والعملاء.
8. محتاجة أعرف منك حاجة مهمة قبل ما نختار Architecture
هل عندك الـ Source Code بتاع الموقع الحالي؟
1. هل عندك إمكانية الوصول للكود؟
أيوه، عندي الـ Frontend Source Code.
لأ، معايا الموقع بس.
لسه محتاجة أسأل صاحب العمل.
2. صاحب العمل عايز يتحكم في إيه؟
المحتوى والصور والمشروعات والوحدات فقط.
كل ده + تغيير وترتيب Layout الصفحات.
كل ده + متابعة الحجوزات وحالة بيع الوحدات والعملاء.
إرسال الإجابة
لأن بناءً على إجابتك هنقدر نحدد هل نستخدم Strapi كـ Headless CMS فقط، ولا نحتاج نطوره ليكون جزء من نظام إدارة عقاري متكامل.

لكن مبدئياً: أنا أميل لاختيار Strapi للمشروع ده، ومش شايفة إن فيه داعي نبني Admin Dashboard كاملة من الصفر طالما المتطلبات الأساسية Content Management.
بالنسبة لموقع Sakinah: Source code access: yes. Required scope: both. ساعدني أحدد Architecture مناسبة باستخدام Strapi.
تمام، كده الصورة وضحت. بما إن عندك الـ Source Code، وصاحب العمل عايز يتحكم في المحتوى والـ Layout وكمان يدير الوحدات والحجوزات والعملاء، فأنا أرشح إننا نبني:
Sakinah CMS & Property Management System
باستخدام Strapi كـ CMS + Custom Business Logic لإدارة العقارات والمبيعات.

الفكرة إننا مش هنستخدم Strapi كـ Admin Dashboard للصور والمحتوى بس، لكن هنخليه الـ Backend الأساسي اللي بيدير بيانات الموقع والعمليات العقارية، مع الاحتفاظ بالـ Frontend الحالي.

وفيه قرار معماري مهم: نفصل بين Content Management وProperty Operations، حتى لو الاتنين موجودين في نفس Strapi Backend.

ليه؟ لأن تعديل صورة مشروع حاجة، وتغيير حالة شقة من Available إلى Reserved حاجة تانية تماماً، وليها صلاحيات وقواعد عمل مختلفة.
1. الـ Architecture اللي أرشحها
Admin Dashboard

Content Editors / Sales / Property Managers / Super Admin
Strapi Backend
CMS Module

Pages, Sections, Media, SEO, Social Links
Property Module

Projects, Buildings, Units, Pricing
Sales Module

Leads, Inquiries, Reservations
System Module

Users, Roles, Audit, Notifications
Existing Website

Arabic / English
Database

PostgreSQL
Media Storage + Email / WhatsApp Integrations
أنا أفضل PostgreSQL للمشروع، خصوصاً إن عندنا علاقات بين المشاريع والمباني والوحدات والحجوزات والعملاء.
2. تقسيم الـ Modules والـ Content Types
خلينا نحدد الـ Data Model قبل ما نبدأ Coding.
A. Content Management Module
ده المسؤول عن كل حاجة بتظهر على الموقع ومش مرتبطة بعملية بيع مباشرة.
Content Type	النوع	وظيفته
Page	Collection	صفحات الموقع
Project	Collection	بيانات المشروعات التسويقية
Global Settings	Single	اللوجو والسوشيال والفوتر
Navigation	Single	القوائم والروابط
SEO Settings	Component	SEO لكل صفحة
Media	Built-in	الصور والفيديوهات
Page Builder

نعمل Dynamic Zone اسمها Sections، وتحتوي على Components زي:
Hero Section
Projects Grid
Image & Text
Statistics
كل Component له حقول خاصة بيه، والـ Admin يقدر يضيفه ويحركه ويحذفه.

مهم: الـ Frontend هو اللي هيكون مسؤول عن تحويل كل Component لشكل بصري. يعني لو أضفنا Component جديد لازم نضيف له Renderer في الموقع أيضاً.
B. Property Management Module
هنا هندير العقارات الفعلية، وده لازم يكون منفصل منطقياً عن الـ CMS.

أقترح الـ Structure ده:
Project

Sakinah 14 / Liora Residence
Building

Building A / Building B
Unit

Apartment / Duplex / Penthouse
Available
Reserved
Sold
الـ Content Types:

1. Project
- Name (Arabic / English)
- Slug
- Location
- Description
- Cover Image
- Gallery
- Project Status
- Completion Date
- Facilities
- Latitude / Longitude
2. Building
- Building Name / Number
- Related Project
- Number of Floors
- Building Status
3. Unit
- Unit Number
- Related Building
- Unit Type
- Floor
- Area
- Bedrooms
- Bathrooms
- Price
- Currency
- Floor Plan
- Images
- Availability Status
نقطة مهمة: سعر الوحدة لازم يكون له تاريخ أو سجل تغييرات لو عايزين نعرف السعر القديم، مش مجرد نعمل overwrite للسعر الحالي.

وأفضل نخلي Unit هو المصدر الأساسي للحالة والسعر، والـ Project يعرض بيانات الوحدات المرتبطة بيه.
C. Sales & Reservation Module
ده الجزء اللي هيحول المشروع من CMS إلى نظام إدارة عقاري فعلي.

أقترح:
Content Type	وظيفته
Lead	بيانات العميل المهتم
Inquiry	استفسار عن مشروع أو وحدة
Reservation	حجز وحدة
Reservation History	سجل تغييرات الحجز
Sales Agent	مسؤول المبيعات
Activity Log	تسجيل العمليات المهمة
مثال لرحلة العميل:
1. Customer visits website
   
   العميل يشوف مشروع أو وحدة.
2. Submit Inquiry
   
   يملأ نموذج التواصل ويطلب معلومات.
3. Lead Created
   
   يتسجل كـ Lead ويتحدد مصدره والمشروع المهتم بيه.
4. Sales Follow-up
   
   موظف المبيعات يتابع العميل ويحدث حالة التواصل.
5. Reservation
   
   لو العميل قرر يحجز، يتم إنشاء Reservation مرتبطة بالوحدة.
6. Confirmation
   
   بعد التأكيد، حالة الوحدة تتغير إلى Reserved.
7. Sale Completed
   
   بعد استكمال إجراءات البيع، تتحول الحالة إلى Sold.
حالات الـ Lead المقترحة:
- New
- Contacted
- Interested
- Follow-up
- Converted
- Not Interested
- Lost
حالات الـ Reservation:
- Pending
- Confirmed
- Cancelled
- Expired
ومهم جداً ما نسمحش بوجود حجزين مؤكدين لنفس الوحدة.

عشان كده لازم عملية الحجز تكون Atomic، مع Database Transaction وقاعدة تمنع التداخل، مش مجرد تغيير Status من الـ Dashboard.

كمان لازم يكون فيه Reservation Expiry Policy، يعني لو الحجز مؤقت ولم يتم تأكيده خلال المدة المحددة، الوحدة ترجع Available حسب قواعد الشركة.
3. صلاحيات المستخدمين داخل Admin Dashboard
أنا مش هدي كل الموظفين صلاحية Super Admin.

أقترح الأدوار دي:
Role	الصلاحيات
Super Admin	كل النظام
Content Editor	صفحات وصور ومحتوى
Property Manager	مشروعات ومباني ووحدات
Sales Manager	متابعة العملاء والحجوزات والتقارير
Sales Agent	العملاء والحجوزات المسموح بها
Viewer	مشاهدة البيانات فقط
Strapi عنده Admin RBAC للتحكم في صلاحيات الـ Admin Users، وكمان نقدر نحدد صلاحيات على مستوى الـ Content Types والحقول. Strapi 5 Documentation


لكن خلي بالك: صلاحيات الـ Admin Panel وصلاحيات الـ Public API Users مش نفس الحاجة. لازم نضبط الاتنين.

مثلاً العميل اللي داخل الموقع يقدر يشوف الوحدات المتاحة فقط، لكن ما يقدرش يشوف بيانات العملاء أو الحجوزات.
4. إزاي نربط الـ Strapi بالموقع الحالي؟
بما إن عندك Source Code، مش محتاجين نعيد بناء الموقع من الصفر.

هنعمل Integration تدريجي.
Frontend Integration
Before
Existing Website → Static / Hardcoded Content
After
Existing Website → API Client → Strapi
مثلاً بدل ما تكون بيانات المشروع مكتوبة داخل الكود:
const projects = [
  {
    name: "Sakinah 14",
    status: "Available"
  }
];
هنسحبها من Strapi:
const response = await fetch(
  `${API_URL}/api/projects?populate=*`
);

const data = await response.json();
وطبعاً في Production هنستخدم API Client منظم، ونعالج Pagination وFiltering وErrors وAuthentication حسب نوع الـ Request.

كمان هنحتاج:
- API للـ Public Website.
- API للـ Admin Operations.
- Draft & Publish عشان المحتوى ما يظهرش قبل النشر.
- Preview للصفحات قبل النشر.
- Cache Invalidation لما المحتوى يتغير.
5. هل نحتاج Custom Development داخل Strapi؟
أيوه، ودي نقطة مهمة جداً.

Strapi بيوفر CRUD جاهز، لكن العمليات العقارية محتاجة Business Logic.

مثلاً:
Operation	Custom Logic
Create Reservation	التأكد إن الوحدة متاحة
Confirm Reservation	تغيير حالة الوحدة
Cancel Reservation	تحرير الوحدة حسب السياسة
Mark as Sold	منع أي حجز جديد
Change Unit Price	تسجيل تاريخ السعر
Assign Lead	توزيع العميل على موظف مبيعات
Generate Reports	تجميع بيانات المبيعات
نقدر ننفذ ده باستخدام:
- Custom Controllers
- Custom Services
- Custom Routes
- Database Transactions
وده مدعوم في Strapi Backend Customization. Strapi 5 Documentation+2


مهم: لو عمليات الحجز والمبيعات كبرت جداً أو بقى عندنا تكاملات كثيرة، ممكن نفصل Sales Service في Backend مستقل مستقبلاً. لكن مش شايفة داعي نبدأ بـ Microservices من أول يوم.
6. الـ Technology Stack المقترح
Layer	Technology
Existing Frontend	نحافظ على التقنية الحالية
CMS & Backend	Strapi 5
Database	PostgreSQL
API	REST
Authentication	Strapi Admin Auth + API Auth
Media	Cloudinary أو S3-compatible storage
Notifications	Email / WhatsApp Integration
Deployment	VPS أو Cloud Hosting
Version Control	GitHub
Strapi 5 بيدعم PostgreSQL وMySQL وSQLite وMariaDB، لكن أنا أميل لـ PostgreSQL في المشروع ده. Strapi 5 Documentation


ومش لازم نستخدم Database منفصلة للـ CMS والـ Property Management في البداية، لكن نحتاج نفصل الـ Data Models والـ Services ونحافظ على العلاقات والقيود بشكل سليم.
7. خطة التنفيذ المقترحة
أنا أفضل نقسم المشروع إلى مراحل، عشان ما نكسرش الموقع الحالي أثناء التطوير.
1. Phase 1 — Technical Discovery
   - مراجعة الـ Frontend Source Code.
   - تحديد Framework والـ Routes.
   - تحديد البيانات الثابتة حالياً.
   - حصر الصفحات والمكونات.
   - فهم الـ Hosting والـ Database الحالية.
   First priority
2. Phase 2 — Strapi CMS
   - إعداد Strapi.
   - بناء Projects وPages وGlobal Settings.
   - إعداد Dynamic Zones.
   - إعداد Arabic / English.
   - ربط الصور والـ Media Library.
3. Phase 3 — Website Integration
   - ربط صفحات الموقع بالـ APIs.
   - بناء Dynamic Page Renderer.
   - ربط Projects وUnits.
   - اختبار اللغة والـ SEO.
4. Phase 4 — Property Management
   - Buildings & Units.
   - Pricing Management.
   - Availability Management.
   - Search & Filters.
   - Inventory Dashboard.
5. Phase 5 — Sales & Reservations
   - Leads Management.
   - Sales Assignment.
   - Reservation Workflow.
   - Notifications.
   - Sales Reports.
6. Phase 6 — Security & Deployment
   - Roles & Permissions.
   - Audit Logs.
   - Database Backups.
   - API Security.
   - Production Deployment.
8. نقطة مهمة قبل البدء: مش كل حاجة لازم تكون Strapi
أنا عايزة أوضح الفرق ده عشان ما نقعش في مشكلة بعدين:
Requirement	الحل الأفضل
تعديل صور الموقع	Strapi
إضافة صفحات وأقسام	Strapi
تغيير Social Links	Strapi
إضافة مشروع	Strapi
إضافة وحدة	Strapi
إدارة توافر الوحدات	Strapi + Custom Services
الحجز ومنع Double Booking	Custom Backend Logic + DB Transactions
إدارة العملاء	Strapi + Custom Sales Logic
تقارير المبيعات	Custom Queries / Reporting
كمان لازم نعمل Backup قبل نقل أي بيانات من الـ Database الحالية. مش هنربط Strapi مباشرة بقاعدة بيانات قديمة بشكل عشوائي؛ توثيق Strapi نفسه بيحذر من استخدام قاعدة بيانات موجودة مسبقاً كقاعدة Strapi. Strapi 5 Documentation

9. عايزة نبدأ بإيه عملياً؟
قبل ما نكتب أي Code، محتاجة نعرف الـ Technical Stack الحالي.
1. الموقع معمول باستخدام إيه؟
Next.js
React
WordPress
HTML / CSS / JavaScript
Technology أخرى / مش عارفة
2. الـ Database الحالية؟
MySQL
PostgreSQL
MongoDB
مش عارفة / الموقع Static
3. الموقع مستضاف فين؟
Hostinger
Vercel
VPS / Cloud Server
مش عارفة
4. هل فيه GitHub Repository؟
أيوه، موجود
الكود عندي Local فقط
لأ
تأكيد التفاصيل
اقتراحي النهائي: نبدأ بـ Technical Discovery ونصمم Database Schema وStrapi Content Types بناءً على الموقع الحالي، وبعدها نبدأ تنفيذ الـ CMS.

مش عايزين نعمل Dashboard شكلها حلو وبس؛ عايزين نعمل نظام صاحب العمل يقدر يعتمد عليه في إدارة الموقع والمخزون العقاري والمبيعات من غير ما يحتاج مطور كل مرة يضيف شقة أو يغير صورة أو يعدّل حالة وحدة.
I'll answer as the answers are not correct u mentioned here are my answers 



- Next.js 16.5 (App Router)
- React 19.3
- TypeScript
- Tailwind CSS 4.3
- Turbopack
- Leaflet (projects map)
- OpenStreetMap tiles
- next/image
- next/font (Inter, Plus Jakarta Sans, Tajawal)
- Self-hosted Frutiger LT Arabic
- Custom Arabic / English i18n (`/ar`, `/en`)
- Next.js proxy for locale routing
- WordPress REST API (blog posts from sakinahegypt.com)
- WhatsApp (`wa.me`)
- ESLint
- Node.js
- npm

No database.

This site keeps its content in code:
- Project and contact data live in src/data/
- Arabic and English copy live in src/i18n/dictionaries/
- Blog posts are fetched from the WordPress API on sakinahegypt.com
- Forms open WhatsApp instead of saving submissions

yes there is a reppo 

Hostinger server
ممتاز! كده عندنا صورة تقنية أوضح بكتير، وإجاباتك بتغيّر شوية من الـ Architecture اللي كنت مقترحها قبل كده.

أهم معلومة هنا إن الموقع مش عنده Backend أو Database حالياً. هو Next.js 16.5 وReact 19.3، والـ Content موجود داخل ملفات TypeScript، باستثناء الـ Blog اللي بيسحب بياناته من WordPress REST API.

وده في الحقيقة وضع كويس جداً للانتقال إلى Strapi؛ لأننا مش محتاجين نعمل Migration معقدة من Database قديمة.
1. الـ Architecture اللي أرشحها بعد معرفة الـ Stack
أنا أرشح نخلي:
- Next.js مسؤول عن الـ Frontend وتجربة المستخدم.
- Strapi مسؤول عن الـ CMS والـ Backend والـ Admin Dashboard.
- PostgreSQL مسؤولة عن تخزين البيانات.
- WordPress يفضل مصدر الـ Blog حالياً، لحد ما نقرر ننقل المقالات.
Admin Dashboard — Strapi

Content / Properties / Sales / Reservations
Strapi 5 — Node.js / TypeScript

REST API + Business Logic + Permissions
PostgreSQL

CMS Content + Properties + Leads + Reservations
Next.js 16.5 — Existing Website

React 19.3 / TypeScript / Tailwind CSS
Website Visitors

Arabic / English
WordPress

Existing Blog API
ملاحظة: الـ Next.js هيستهلك Strapi APIs، وممكن نتعامل مع Strapi من Server Components أو Server-side data layer بدل ما كل البيانات تتجاب من المتصفح مباشرة.
2. إيه اللي هيتغير في الـ Existing Code؟
مش هنحتاج نعيد كتابة الموقع. هنحتاج ننقل البيانات من ملفات الكود إلى Strapi تدريجياً.
Current location	New location
src/data/	Strapi Content Types
src/i18n/dictionaries/	Strapi localized content
WordPress REST API	يفضل كما هو مبدئياً
WhatsApp Forms	Leads API + WhatsApp integration
Static Project Data	Projects & Units APIs
Static Contact Data	Global Settings API
مثال عملي
حالياً ممكن يكون عندك Project Object داخل src/data/.

بدل ما كل مرة تضيفي مشروع جديد وتعدلي الكود وتعملي Deploy، هنعمل Content Type اسمه Project في Strapi.

الـ Admin هيدخل Dashboard ويضيف المشروع، والموقع هيعرضه تلقائياً.

وده بالضبط الهدف الأساسي من التحويل: فصل الـ Content عن الـ Code.
3. الـ Content Types المناسبة للموقع
أقترح التقسيم التالي:
CMS
- Page
- Page Section (Dynamic Zone Components)
- Global Settings
- Navigation
- SEO
- Project Category
Property Management
- Project
- Building
- Unit
- Unit Price History
- Payment Plan
- Amenity
Sales Management
- Lead
- Inquiry
- Reservation
- Reservation History
- Sales Agent
- Activity Log
نقطة مهمة بخصوص Projects
مش عايزة نخلط بين المشروع التسويقي والوحدات الفعلية.

مثلاً:
- Project: Liora Residence
- Building: Building A
- Unit: A-101
- Unit: A-102
الـ Project فيه الصور والوصف والموقع والخدمات، لكن الـ Unit فيها السعر والمساحة والحالة والتفاصيل الخاصة بالوحدة.

وده هيساعدنا نستخدم نفس بيانات المشروع في صفحات الموقع والـ Admin Dashboard وتقارير المبيعات.
4. هل نستخدم Strapi Page Builder؟
أيوه، ودي من أهم أجزاء المشروع.

هنجهز Components قابلة لإعادة الاستخدام، مثلاً:
Component	Admin controls
Hero	Image, Title, CTA
Project Slider	Select Projects
Text & Image	Text, Image, Position
Statistics	Numbers, Labels
Gallery	Images, Order
Testimonials	Customer Quotes
CTA	Text, Button, Link
الـ Admin يقدر يرتب الـ Sections ويضيف ويحذف منها.

لكن هنعمل Validation في الـ Frontend، بحيث أي Component غير معروف ما يكسرش الصفحة.

أنا أرشح كمان نضيف Draft Preview وPublish Workflow، بحيث الموظف يجهز صفحة ويشوفها قبل ما تظهر للزوار.
5. نقطة مهمة جداً: WordPress Blog
أنا مش هأنقل الـ Blog إلى Strapi في أول مرحلة.

خلينا نحتفظ بالـ Integration الحالي:
Next.js
   |
   |---- Strapi API
   |       ├── Projects
   |       ├── Units
   |       ├── Pages
   |       └── Global Settings
   |
   |---- WordPress REST API
           └── Blog Posts
ليه؟
- نقلل حجم التغييرات في المشروع.
- نحافظ على المقالات والـ URLs الحالية.
- نقدر ننقل الـ Blog لاحقاً لو صاحب العمل عايز Dashboard واحدة لكل المحتوى.
6. التعامل مع WhatsApp Forms
هنا أقترح نطور الـ Flow الحالي بدل ما نستبدله تماماً.

حالياً:
Website Form
     |
     v
WhatsApp
بعد التطوير:
Website Form
     |
     v
Strapi Leads API
     |
     ├── Save Lead in Database
     |
     └── Open WhatsApp
بالتالي:
- كل عميل مهتم يتسجل في النظام.
- نعرف العميل مهتم بأي مشروع أو وحدة.
- نعرف مصدر العميل.
- موظف المبيعات يقدر يتابع العميل.
- يفضل WhatsApp وسيلة التواصل الأساسية لو ده المطلوب.
ومهم إن تسجيل الـ Lead يتم Server-side، مع Validation وRate Limiting وحماية من Spam، مش إننا نفتح Public CRUD API بدون قيود.
7. Hosting Architecture على Hostinger
دي نقطة لازم نتحقق منها قبل ما نقرر طريقة الـ Deployment.

Hostinger عنده اختلاف بين Web Hosting / Cloud Hosting وVPS.

حسب توثيق Hostinger الحالي:
- Next.js متاح على Node.js Web Apps.
- Strapi يحتاج VPS في طريقة الاستضافة الموضحة في توثيقهم.
- Strapi يحتاج موارد مناسبة؛ التوصية الرسمية 4GB RAM أو أكثر، والحد الأدنى 2GB. 
  Hostinger+2
لو عندكم VPS، ممكن يكون عندنا:
Hostinger VPS
Nginx — Reverse Proxy
Next.js
Port 3000
Strapi
Port 1337
PostgreSQL
Port 5432
Illustrative deployment — each service should have private network access and proper security.
ممكن نستخدم Subdomains:
- home.sakinahegypt.com → Next.js Website
- cms.sakinahegypt.com → Strapi Admin
- cms.sakinahegypt.com/api → Strapi API
ونخلي PostgreSQL غير متاحة Publicly.

لو السيرفر الحالي مش VPS، هنحتاج نقرر هل نرقّي الاستضافة أو نستضيف Strapi على VPS منفصل.
8. Technical Requirements قبل إنشاء المشروع
بالنسبة لـ Strapi 5، التوثيق الحالي بيوضح دعم Node.js LTS، وقواعد بيانات PostgreSQL 14+، مع توصية PostgreSQL 17. Strapi 5 Documentation+1


أنا أرشح:
- Strapi 5 بأحدث إصدار Stable متوافق.
- TypeScript.
- Node.js 24 LTS إذا كان متاحاً ومتوافقاً مع بقية بيئة التشغيل.
- PostgreSQL 17.
- npm.
- Separate GitHub Repository للـ Backend.
ومتطلبات Strapi والـ Next.js مش لازم تكون متطابقة في كل التفاصيل؛ نقدر نشغل كل تطبيق بإصدار Node مناسب ليه لو احتجنا.

مراجع التنفيذ:
- Strapi Installation
- Strapi Deployment
- Database Configuration
- Next.js Deployment
9. تنظيم GitHub Repositories
بما إن عندك Repository للموقع، أنا أفضل نفصل المشروعين:
sakina-website/
    ├── src/
    ├── public/
    ├── package.json
    └── next.config.ts

sakina-cms/
    ├── src/
    │   ├── api/
    │   ├── components/
    │   ├── extensions/
    │   └── policies/
    ├── config/
    ├── database/
    ├── types/
    └── package.json
الفصل ده هيساعدنا في:
- Independent deployments.
- Independent dependencies.
- Easier maintenance.
- Better separation of responsibilities.
وهنعمل Development وStaging وProduction environments، مع عدم وضع Secrets في GitHub.
10. ترتيب التنفيذ اللي أنصحك بيه
مش هنبدأ بكل الـ Modules مرة واحدة.
Priority	Deliverable
1	Strapi setup + PostgreSQL
2	Projects + Units
3	Connect Next.js with Strapi
4	Dynamic Pages + Sections
5	Global Settings + Media
6	Leads Management
7	Reservations + Inventory
8	Roles + Reports + Audit Logs
السبب إننا عايزين نثبت أولاً إن الموقع يقدر يسحب بياناته من Strapi ويعرضها بشكل سليم، قبل ما ندخل في العمليات التجارية الأكثر تعقيداً.

كمان أنصح بعمل Data Import Script يقرأ ملفات src/data/ الحالية وينقل بيانات المشروعات إلى Strapi، بدلاً من إدخال كل مشروع يدوياً. ونراجع النتائج قبل نشرها.
محتاجة منك تأكيد واحد قبل ما نبدأ التنفيذ
لما بتقولي Hostinger Server، هل الاستضافة الحالية هي:
نوع استضافة Hostinger
Hostinger VPS
Hostinger Cloud Hosting
Hostinger Web Hosting / Business Hosting
مش متأكدة
لو VPS، كام RAM؟
4 GB
8 GB
16 GB أو أكثر
مش عارفة
تأكيد
بعدها نقدر نبدأ أول خطوة فعلية: إنشاء Strapi Backend وتجهيز PostgreSQL والـ initial Content Types، مع الحفاظ على الموقع الحالي شغال طول فترة التطوير.
و كل اللي هنعمله ب ستراب ده هيكون ببلاش ؟
أيوه، تقدري تعملي تقريباً كل الـ Architecture اللي اتكلمنا عنها باستخدام Strapi من غير ما تدفعي اشتراك لـ Strapi نفسه. ❤️

لكن مهم نفرّق بين تكلفة Strapi وتكلفة تشغيل النظام بالكامل.
1. إيه المجاني وإيه المدفوع؟
Feature	التكلفة
Strapi Community Edition	مجاني
Admin Dashboard	مجاني
Content Types & CRUD	مجاني
REST APIs	مجاني
Dynamic Zones	مجاني
Media Library الأساسية	مجاني
Arabic / English i18n	مجاني
PostgreSQL	مجاني ومفتوح المصدر
Custom Controllers & Services	مجاني
Custom Business Logic	مجاني
Admin RBAC الأساسي	مجاني
بعض Enterprise Features	مدفوع
Strapi Cloud Hosting	مدفوع
المصدر: Strapi Pricing.
2. هل نقدر نعمل Dashboard العقارات كلها بالنسخة المجانية؟
أيوه.

يعني نقدر نعمل:
- إدارة المشاريع.
- إضافة وتعديل وحذف الوحدات.
- إدارة الصور والـ Galleries.
- إدارة صفحات الموقع والـ Layout.
- إدارة Social Media Links.
- إدارة العملاء والـ Leads.
- إدارة الحجوزات.
- متابعة حالة الوحدات.
- صلاحيات المستخدمين الأساسية.
كل ده ممكن نطوره باستخدام Community Edition، من غير شراء Strapi Enterprise.
3. طيب إيه الحاجات اللي ممكن ندفع فيها؟
Item	هل لازم ندفع؟
Strapi License	لا
PostgreSQL License	لا
Hostinger VPS	حسب باقتكم الحالية
Domain	موجود عندكم بالفعل
Image Storage	ممكن نستخدم Local Storage أو خدمة مدفوعة
Backups	حسب الاستضافة وطريقة التنفيذ
WhatsApp Business API	لو استخدمنا تكامل رسمي مدفوع
Email Service	حسب مزود الخدمة
Developer Time	تكلفة التطوير والصيانة
4. أنا أرشح إيه لمشروع Sakinah؟
نعمل Architecture بأقل تكلفة ممكنة:
Strapi Community
Free
PostgreSQL
Free
Next.js
Free
Self-hosted Media
No extra license
Hosting

استخدام Hostinger الحالي لو مواصفاته تسمح.
نصيحتي: متشتريش Strapi Enterprise ولا Strapi Cloud في المرحلة دي. ابدئي بالـ Community Edition، ونقدر نعمل Custom Admin Features ونطور النظام حسب احتياجات الشركة.

بس خلي بالك: المجاني هنا معناه إن مفيش License Fee، مش إن تشغيل النظام وصيانته مفيهمش تكلفة.
can i have this conversation in a file called StrapiDashboard.md
Worked for 1s
Created! I've organized our Strapi discussion into a Markdown file, including the architecture, database structure, modules, integrations, deployment, implementation phases, and costs.
StrapiDashboard.md

