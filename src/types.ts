export interface Location {
  lat: number;
  lng: number;
}

export interface Business {
  id: string;
  name: string;
  description: string;
  category: string;
  location: Location;
  address: string;
  averageRating: number;
  reviewCount: number;
  createdAt: any;
}

export interface Review {
  id: string;
  businessId: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
  createdAt: any;
}
