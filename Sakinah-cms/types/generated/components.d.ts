import type { Schema, Struct } from '@strapi/strapi';

export interface ProjectModelTab extends Struct.ComponentSchema {
  collectionName: 'components_project_model_tabs';
  info: {
    description: 'Floor-plan tab shown in the Models & Areas section';
    displayName: 'Unit Model Tab';
  };
  attributes: {
    image: Schema.Attribute.Media<'images'>;
    imagePath: Schema.Attribute.String;
    label: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface ProjectStat extends Struct.ComponentSchema {
  collectionName: 'components_project_stats';
  info: {
    description: 'Key metric displayed in the project stats row (e.g. Units, Area, Delivery)';
    displayName: 'Project Stat';
  };
  attributes: {
    label: Schema.Attribute.String & Schema.Attribute.Required;
    value: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface SectionsContactSection extends Struct.ComponentSchema {
  collectionName: 'components_sections_contact_sections';
  info: {
    description: 'Embedded contact block and inquiry form';
    displayName: 'Contact Section';
  };
  attributes: {
    heading: Schema.Attribute.String;
    showForm: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>;
    subtitle: Schema.Attribute.Text;
  };
}

export interface SectionsCta extends Struct.ComponentSchema {
  collectionName: 'components_sections_ctas';
  info: {
    description: 'Short call to action';
    displayName: 'Call to Action';
  };
  attributes: {
    body: Schema.Attribute.Text;
    buttonHref: Schema.Attribute.String;
    buttonLabel: Schema.Attribute.String;
    heading: Schema.Attribute.String;
  };
}

export interface SectionsFeatureItem extends Struct.ComponentSchema {
  collectionName: 'components_sections_feature_items';
  info: {
    description: 'Single feature or amenity item';
    displayName: 'Feature Item';
  };
  attributes: {
    description: Schema.Attribute.Text;
    icon: Schema.Attribute.String;
    title: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface SectionsFeatures extends Struct.ComponentSchema {
  collectionName: 'components_sections_features';
  info: {
    description: 'Grid of project or brand features';
    displayName: 'Features & Amenities';
  };
  attributes: {
    heading: Schema.Attribute.String;
    items: Schema.Attribute.Component<'sections.feature-item', true>;
    subtitle: Schema.Attribute.Text;
  };
}

export interface SectionsGallery extends Struct.ComponentSchema {
  collectionName: 'components_sections_galleries';
  info: {
    description: 'Photo gallery section';
    displayName: 'Gallery';
  };
  attributes: {
    heading: Schema.Attribute.String;
    images: Schema.Attribute.Media<'images', true>;
    subtitle: Schema.Attribute.Text;
  };
}

export interface SectionsHero extends Struct.ComponentSchema {
  collectionName: 'components_sections_heroes';
  info: {
    description: 'Homepage or page hero';
    displayName: 'Hero';
  };
  attributes: {
    backgroundImage: Schema.Attribute.Media<'images'>;
    ctaHref: Schema.Attribute.String;
    ctaLabel: Schema.Attribute.String;
    imagePath: Schema.Attribute.String;
    subtitle: Schema.Attribute.Text;
    title: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface SectionsProjectsGrid extends Struct.ComponentSchema {
  collectionName: 'components_sections_projects_grids';
  info: {
    description: 'Project listing section';
    displayName: 'Projects Grid';
  };
  attributes: {
    heading: Schema.Attribute.String;
    limit: Schema.Attribute.Integer &
      Schema.Attribute.SetMinMax<
        {
          min: 1;
        },
        number
      > &
      Schema.Attribute.DefaultTo<6>;
    onlyAvailable: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    subtitle: Schema.Attribute.Text;
  };
}

export interface SectionsProjectsSlider extends Struct.ComponentSchema {
  collectionName: 'components_sections_projects_sliders';
  info: {
    description: 'Horizontal showcase of projects';
    displayName: 'Projects Slider';
  };
  attributes: {
    heading: Schema.Attribute.String;
    limit: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<6>;
    onlyAvailable: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    subtitle: Schema.Attribute.Text;
  };
}

export interface SectionsStatistics extends Struct.ComponentSchema {
  collectionName: 'components_sections_statistics';
  info: {
    description: 'Key numbers and milestones';
    displayName: 'Statistics';
  };
  attributes: {
    heading: Schema.Attribute.String;
    items: Schema.Attribute.Component<'project.stat', true>;
  };
}

export interface SectionsTestimonialItem extends Struct.ComponentSchema {
  collectionName: 'components_sections_testimonial_items';
  info: {
    description: 'Customer quote and attribution';
    displayName: 'Testimonial Item';
  };
  attributes: {
    author: Schema.Attribute.String & Schema.Attribute.Required;
    quote: Schema.Attribute.Text & Schema.Attribute.Required;
    rating: Schema.Attribute.Integer &
      Schema.Attribute.SetMinMax<
        {
          max: 5;
          min: 1;
        },
        number
      > &
      Schema.Attribute.DefaultTo<5>;
    role: Schema.Attribute.String;
  };
}

export interface SectionsTestimonials extends Struct.ComponentSchema {
  collectionName: 'components_sections_testimonials';
  info: {
    description: 'Client reviews and quotes';
    displayName: 'Testimonials';
  };
  attributes: {
    heading: Schema.Attribute.String;
    items: Schema.Attribute.Component<'sections.testimonial-item', true>;
  };
}

export interface SectionsTextImage extends Struct.ComponentSchema {
  collectionName: 'components_sections_text_images';
  info: {
    description: 'Copy beside an image';
    displayName: 'Text and Image';
  };
  attributes: {
    body: Schema.Attribute.Text;
    heading: Schema.Attribute.String;
    image: Schema.Attribute.Media<'images'>;
    imagePath: Schema.Attribute.String;
    imagePosition: Schema.Attribute.Enumeration<['left', 'right']> &
      Schema.Attribute.DefaultTo<'right'>;
  };
}

export interface SharedNavItem extends Struct.ComponentSchema {
  collectionName: 'components_shared_nav_items';
  info: {
    description: 'Header or footer navigation link';
    displayName: 'Nav Item';
  };
  attributes: {
    href: Schema.Attribute.String & Schema.Attribute.Required;
    label: Schema.Attribute.String & Schema.Attribute.Required;
    openInNewTab: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    sortOrder: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>;
  };
}

export interface SharedSeo extends Struct.ComponentSchema {
  collectionName: 'components_shared_seos';
  info: {
    description: 'Search engine metadata and social sharing image';
    displayName: 'SEO';
  };
  attributes: {
    metaDescription: Schema.Attribute.Text;
    metaTitle: Schema.Attribute.String;
    noIndex: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    ogImage: Schema.Attribute.Media<'images'>;
  };
}

declare module '@strapi/strapi' {
  export namespace Public {
    export interface ComponentSchemas {
      'project.model-tab': ProjectModelTab;
      'project.stat': ProjectStat;
      'sections.contact-section': SectionsContactSection;
      'sections.cta': SectionsCta;
      'sections.feature-item': SectionsFeatureItem;
      'sections.features': SectionsFeatures;
      'sections.gallery': SectionsGallery;
      'sections.hero': SectionsHero;
      'sections.projects-grid': SectionsProjectsGrid;
      'sections.projects-slider': SectionsProjectsSlider;
      'sections.statistics': SectionsStatistics;
      'sections.testimonial-item': SectionsTestimonialItem;
      'sections.testimonials': SectionsTestimonials;
      'sections.text-image': SectionsTextImage;
      'shared.nav-item': SharedNavItem;
      'shared.seo': SharedSeo;
    }
  }
}
