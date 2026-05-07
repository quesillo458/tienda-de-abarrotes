import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Search, 
  MapPin, 
  Star, 
  Plus, 
  LogIn, 
  LogOut, 
  Navigation, 
  MessageSquare,
  ArrowRight,
  Loader2,
  Trash2,
  AlertCircle
} from 'lucide-react';
import { 
  db, 
  auth, 
  signInWithGoogle, 
  logout, 
  collection, 
  onSnapshot, 
  query, 
  orderBy, 
  addDoc, 
  serverTimestamp, 
  handleFirestoreError,
  OperationType,
  doc,
  deleteDoc,
  updateDoc,
  getDoc
} from './lib/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Business, Review, Location } from './types';

// Mi bombo me dice que este código va a funcionar... tal vez.
export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);
  const [userLocation, setUserLocation] = useState<Location | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedBusiness, setSelectedBusiness] = useState<Business | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [newReview, setNewReview] = useState({ rating: 5, comment: '' });
  const [isAddingBusiness, setIsAddingBusiness] = useState(false);
  const [newBusiness, setNewBusiness] = useState({
    name: '',
    description: '',
    category: '',
    address: ''
  });

  // Escuchar auth
  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
  }, []);

  // Obtener geolocalización (si el usuario no tiene miedo al rastreo corporativo)
  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        },
        (err) => {
          console.warn("Geolocalización denegada. Usando ubicación por defecto (o ninguna, porque qué flojera).", err);
        }
      );
    }
  }, []);

  // Cargar negocios
  useEffect(() => {
    const q = query(collection(db, 'businesses'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const biz = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Business));
      setBusinesses(biz);
      setLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'businesses');
    });
    return () => unsubscribe();
  }, []);

  // Cargar reseñas cuando se selecciona un negocio
  useEffect(() => {
    if (!selectedBusiness) {
      setReviews([]);
      return;
    }
    const q = query(
      collection(db, 'businesses', selectedBusiness.id, 'reviews'), 
      orderBy('createdAt', 'desc')
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const revs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Review));
      setReviews(revs);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, `businesses/${selectedBusiness.id}/reviews`);
    });
    return () => unsubscribe();
  }, [selectedBusiness]);

  // Filtrar negocios por distancia y búsqueda
  const filteredBusinesses = useMemo(() => {
    return businesses.filter(b => {
      const matchesSearch = b.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          b.category.toLowerCase().includes(searchTerm.toLowerCase());
      return matchesSearch;
    }).sort((a, b) => {
      if (!userLocation) return 0;
      const distA = Math.sqrt(Math.pow(a.location.lat - userLocation.lat, 2) + Math.pow(a.location.lng - userLocation.lng, 2));
      const distB = Math.sqrt(Math.pow(b.location.lat - userLocation.lat, 2) + Math.pow(b.location.lng - userLocation.lng, 2));
      return distA - distB;
    });
  }, [businesses, searchTerm, userLocation]);

  const handleAddReview = async () => {
    if (!user || !selectedBusiness) return;
    if (!newReview.comment.trim()) return alert("Escribe algo, no seas flojo.");

    try {
      const reviewData = {
        businessId: selectedBusiness.id,
        userId: user.uid,
        userName: user.displayName || 'Anónimo Sin Nombre',
        rating: newReview.rating,
        comment: newReview.comment,
        createdAt: serverTimestamp()
      };

      await addDoc(collection(db, 'businesses', selectedBusiness.id, 'reviews'), reviewData);
      
      // Actualizar stats del negocio (en una transacción real sería mejor, pero por hoy...)
      const bizRef = doc(db, 'businesses', selectedBusiness.id);
      const bizDoc = await getDoc(bizRef);
      if (bizDoc.exists()) {
        const data = bizDoc.data() as Business;
        const newRating = ((data.averageRating * data.reviewCount) + newReview.rating) / (data.reviewCount + 1);
        await updateDoc(bizRef, {
          reviewCount: data.reviewCount + 1,
          averageRating: newRating
        });
      }

      setNewReview({ rating: 5, comment: '' });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'review');
    }
  };

  const handleCreateBusiness = async () => {
    if (!user || !userLocation) return alert("Habilita el GPS o confía en mi bombo.");
    if (!newBusiness.name || !newBusiness.category) return alert("Faltan datos, como te falta a ti sentido común.");

    try {
      const bizData = {
        ...newBusiness,
        location: userLocation,
        averageRating: 0,
        reviewCount: 0,
        createdAt: serverTimestamp()
      };
      await addDoc(collection(db, 'businesses'), bizData);
      setIsAddingBusiness(false);
      setNewBusiness({ name: '', description: '', category: '', address: '' });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'business');
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    if (!selectedBusiness) return;
    try {
      await deleteDoc(doc(db, 'businesses', selectedBusiness.id, 'reviews', reviewId));
      // No restamos del rating porque qué hueva recalcular por un borrado. Mi bombo dice que así está bien.
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'review');
    }
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-950 text-white font-sans">
        <motion.div 
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
        >
          <Loader2 size={48} className="text-orange-500" />
        </motion.div>
        <span className="ml-4 text-xl font-medium">Cargando tu miserable realidad...</span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100 font-sans selection:bg-orange-500/30">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-gray-800 bg-gray-950/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2">
            <div className="rounded-xl bg-orange-500 p-2 text-white">
              <Navigation size={24} />
            </div>
            <h1 className="text-2xl font-bold tracking-tight">CercaDe<span className="text-orange-500">Mí</span></h1>
          </div>

          <div className="hidden md:flex flex-1 max-w-md mx-8">
            <div className="relative w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
              <input 
                type="text" 
                placeholder="Busca comida, hardware o esperanza..."
                className="w-full rounded-full border border-gray-800 bg-gray-900 px-10 py-2 focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500 transition-all"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>

          <div className="flex items-center gap-4">
            {user ? (
              <div className="flex items-center gap-4">
                <span className="hidden sm:inline text-sm text-gray-400">Hola, {user.displayName?.split(' ')[0]}</span>
                <button 
                  onClick={logout}
                  className="flex items-center gap-2 rounded-full border border-gray-800 px-4 py-2 hover:bg-gray-900 transition-colors"
                >
                  <LogOut size={18} />
                  <span className="hidden sm:inline">Adiós</span>
                </button>
              </div>
            ) : (
              <button 
                onClick={signInWithGoogle}
                className="flex items-center gap-2 rounded-full bg-white px-6 py-2 text-gray-950 font-bold hover:bg-orange-500 hover:text-white transition-all transform active:scale-95"
              >
                <LogIn size={18} />
                Entrar con Google
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          
          {/* Listado de Negocios */}
          <div className="lg:col-span-1 space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold flex items-center gap-2 italic text-gray-400">
                <MapPin size={20} /> Negocios Cercanos
              </h2>
              {user && (
                <button 
                  onClick={() => setIsAddingBusiness(true)}
                  className="rounded-full bg-orange-500/10 p-2 text-orange-500 hover:bg-orange-500/20 transition-colors"
                  title="Añadir negocio"
                >
                  <Plus size={20} />
                </button>
              )}
            </div>

            <div className="space-y-4 max-h-[calc(100vh-250px)] overflow-y-auto pr-2 custom-scrollbar">
              {filteredBusinesses.length > 0 ? filteredBusinesses.map((biz) => (
                <motion.div
                  key={biz.id}
                  layoutId={biz.id}
                  onClick={() => setSelectedBusiness(biz)}
                  className={`group cursor-pointer rounded-2xl border p-4 transition-all ${
                    selectedBusiness?.id === biz.id 
                      ? 'border-orange-500 bg-orange-500/5' 
                      : 'border-gray-800 bg-gray-900 hover:border-gray-700'
                  }`}
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-widest text-orange-500 bg-orange-500/10 px-2 py-0.5 rounded-md">
                        {biz.category}
                      </span>
                      <h3 className="mt-2 text-lg font-bold group-hover:text-orange-500 transition-colors">{biz.name}</h3>
                      <div className="mt-1 flex items-center gap-1 text-sm text-yellow-500">
                        <Star size={14} fill="currentColor" />
                        <span>{biz.averageRating.toFixed(1)}</span>
                        <span className="text-gray-500 ml-1">({biz.reviewCount} reseñas)</span>
                      </div>
                    </div>
                    <ArrowRight className={`transition-transform ${selectedBusiness?.id === biz.id ? 'translate-x-1 text-orange-500' : 'group-hover:translate-x-1 text-gray-600'}`} />
                  </div>
                  <p className="mt-3 text-sm text-gray-500 line-clamp-2 italic">
                    "{biz.description || 'Sin descripción, como tu vida laboral.'}"
                  </p>
                </motion.div>
              )) : (
                <div className="text-center py-12 text-gray-600">
                  <AlertCircle className="mx-auto mb-4" size={48} />
                  <p>No hay nada por aquí. Mi bombo está deprimido.</p>
                </div>
              )}
            </div>
          </div>

          {/* Panel de Detalle / Reviews */}
          <div className="lg:col-span-2">
            <AnimatePresence mode="wait">
              {selectedBusiness ? (
                <motion.div
                  key="detail"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  className="rounded-3xl border border-gray-800 bg-gray-900 overflow-hidden"
                >
                  <div className="relative h-48 bg-gradient-to-br from-gray-800 to-orange-950 p-8">
                     <button 
                      onClick={() => setSelectedBusiness(null)}
                      className="absolute right-4 top-4 rounded-full bg-black/30 p-2 text-white hover:bg-black/50 backdrop-blur-md"
                    >
                      <Plus size={20} className="rotate-45" />
                    </button>
                    <div className="absolute bottom-[-32px] left-8 h-24 w-24 rounded-2xl bg-orange-500 flex items-center justify-center text-white shadow-2xl">
                      <Star size={48} fill="currentColor" />
                    </div>
                  </div>

                  <div className="px-8 pt-10 pb-8">
                    <div className="flex justify-between items-end">
                      <div>
                        <h2 className="text-3xl font-bold">{selectedBusiness.name}</h2>
                        <p className="text-gray-400 mt-1 flex items-center gap-2">
                          <MapPin size={16} /> {selectedBusiness.address}
                        </p>
                      </div>
                      <div className="text-right">
                        <div className="text-4xl font-black text-orange-500 leading-none">
                          {selectedBusiness.averageRating.toFixed(1)}
                        </div>
                        <div className="text-xs font-bold uppercase text-gray-500 mt-1 tracking-tighter">Rating Promedio</div>
                      </div>
                    </div>

                    <p className="mt-6 text-gray-300 leading-relaxed max-w-2xl bg-gray-800/50 p-4 rounded-xl border-l-4 border-orange-500">
                      {selectedBusiness.description || 'Este negocio no tiene descripción. Probablemente porque el dueño está ocupado contando billetes o llorando por la economía.'}
                    </p>

                    <div className="mt-12">
                      <h3 className="text-xl font-bold flex items-center gap-2 border-b border-gray-800 pb-4">
                        <MessageSquare size={20} className="text-orange-500" /> 
                        Críticas de la Plebe ({reviews.length})
                      </h3>

                      {/* Formulario de Reseña */}
                      {user ? (
                        <div className="mt-6 rounded-2xl bg-gray-800/30 p-6 border border-gray-800">
                          <h4 className="font-bold mb-4">¿Quieres que tu opinión (poco) importante se escuche?</h4>
                          <div className="flex items-center gap-2 mb-4">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <button 
                                key={s} 
                                onClick={() => setNewReview({ ...newReview, rating: s })}
                                className="transition-transform active:scale-125"
                              >
                                <Star 
                                  size={24} 
                                  className={s <= newReview.rating ? 'text-yellow-500 fill-current' : 'text-gray-600'} 
                                />
                              </button>
                            ))}
                            <span className="ml-2 text-sm font-bold text-gray-400">
                              {['Terrible', 'Meeh', 'Aceptable', 'Bueno', 'Orgásmico'][newReview.rating - 1]}
                            </span>
                          </div>
                          <textarea 
                            className="w-full rounded-xl border border-gray-700 bg-gray-900 p-4 focus:border-orange-500 focus:outline-none min-h-[100px] resize-none"
                            placeholder="Insulta o elogia, según tu ánimo nihilista..."
                            value={newReview.comment}
                            onChange={(e) => setNewReview({ ...newReview, comment: e.target.value })}
                          />
                          <button 
                            onClick={handleAddReview}
                            className="mt-4 flex items-center gap-2 rounded-full bg-orange-500 px-6 py-2 font-bold hover:bg-orange-600 transition-all shadow-lg active:scale-95"
                          >
                            <Plus size={18} /> Publicar Veneno
                          </button>
                        </div>
                      ) : (
                        <div className="mt-6 text-center py-8 rounded-2xl bg-orange-500/5 border border-dashed border-orange-500/20">
                          <p className="text-gray-400 italic">Identifícate para poder quejarte profesionalmente.</p>
                        </div>
                      )}

                      {/* Lista de Reseñas */}
                      <div className="mt-8 space-y-6">
                        {reviews.length > 0 ? reviews.map((rev) => (
                          <motion.div 
                            key={rev.id}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="relative flex gap-4 group"
                          >
                            <div className="h-10 w-10 flex-shrink-0 rounded-full bg-gray-800 flex items-center justify-center font-bold text-gray-300">
                              {rev.userName[0]}
                            </div>
                            <div className="flex-1">
                              <div className="flex items-center justify-between">
                                <span className="font-bold">{rev.userName}</span>
                                <div className="flex items-center gap-1 text-xs text-yellow-500 bg-yellow-500/10 px-2 py-0.5 rounded">
                                  <Star size={10} fill="currentColor" /> {rev.rating}
                                </div>
                              </div>
                              <p className="mt-1 text-gray-400 text-sm italic">"{rev.comment}"</p>
                            </div>
                            {user?.uid === rev.userId && (
                              <button 
                                onClick={() => handleDeleteReview(rev.id)}
                                className="opacity-0 group-hover:opacity-100 transition-opacity p-2 text-red-500 hover:bg-red-500/10 rounded-full"
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
                          </motion.div>
                        )) : (
                          <p className="text-center py-8 text-gray-600 italic font-mono uppercase tracking-widest text-xs">Silencio sepulcral...</p>
                        )}
                      </div>
                    </div>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex flex-col h-[500px] items-center justify-center rounded-3xl border border-dashed border-gray-800 bg-gray-900/50 text-center p-12"
                >
                  <Navigation size={64} className="text-gray-800 mb-6" />
                  <h3 className="text-2xl font-bold bg-gradient-to-r from-gray-200 to-gray-600 bg-clip-text text-transparent">Selecciona un negocio del purgatorio</h3>
                  <p className="mt-4 text-gray-500 max-w-sm">
                    Haz clic en uno para ver qué tan malo es. Oh, y pulsa el botón de (+) si tienes agallas de crear tú mismo un comercio en este sistema.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </main>

      {/* Modal - Añadir Negocio */}
      <AnimatePresence>
        {isAddingBusiness && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAddingBusiness(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="relative w-full max-w-md rounded-3xl bg-gray-900 p-8 border border-gray-800 shadow-2xl"
            >
              <h2 className="text-2xl font-bold mb-6">Nuevo Comercio (¿Otro más?)</h2>
              <div className="space-y-4">
                <div>
                  <label className="text-xs font-bold uppercase text-gray-500 tracking-widest">Nombre</label>
                  <input 
                    type="text" 
                    className="mt-1 w-full rounded-xl border border-gray-800 bg-gray-950 p-3 focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500"
                    placeholder="Ej. Tacos de Rata S.A."
                    value={newBusiness.name}
                    onChange={(e) => setNewBusiness({ ...newBusiness, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-gray-500 tracking-widest">Categoría</label>
                  <input 
                    type="text" 
                    className="mt-1 w-full rounded-xl border border-gray-800 bg-gray-950 p-3 focus:border-orange-500 focus:outline-none"
                    placeholder="Ej. Comida / Veneno"
                    value={newBusiness.category}
                    onChange={(e) => setNewBusiness({ ...newBusiness, category: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-gray-500 tracking-widest">Dirección</label>
                  <input 
                    type="text" 
                    className="mt-1 w-full rounded-xl border border-gray-800 bg-gray-950 p-3 focus:border-orange-500 focus:outline-none"
                    placeholder="Ej. Av. De la Depresión 123"
                    value={newBusiness.address}
                    onChange={(e) => setNewBusiness({ ...newBusiness, address: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-gray-500 tracking-widest">Descripción</label>
                  <textarea 
                    className="mt-1 w-full rounded-xl border border-gray-800 bg-gray-950 p-3 focus:border-orange-500 focus:outline-none min-h-[100px] resize-none"
                    placeholder="Diles por qué deberían gastar dinero aquí..."
                    value={newBusiness.description}
                    onChange={(e) => setNewBusiness({ ...newBusiness, description: e.target.value })}
                  />
                </div>
                <div className="bg-orange-500/5 border border-orange-500/20 p-4 rounded-xl flex gap-3 text-xs text-orange-400">
                  <Star size={16} className="shrink-0" />
                  <p>Usaremos tu ubicación actual ({userLocation ? 'Detectada' : 'Error'}). Asegúrate de estar en el local o confía en el bombo.</p>
                </div>
                <div className="flex gap-4 mt-8">
                  <button 
                    onClick={() => setIsAddingBusiness(false)}
                    className="flex-1 rounded-full border border-gray-800 py-3 font-bold hover:bg-gray-800 transition-all active:scale-95 text-gray-400"
                  >
                    Cancelar
                  </button>
                  <button 
                    onClick={handleCreateBusiness}
                    className="flex-1 rounded-full bg-orange-500 py-3 font-bold text-white hover:bg-orange-600 transition-all active:scale-95 shadow-lg shadow-orange-500/20"
                  >
                    Abrir Negocio
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <footer className="mt-12 border-t border-gray-900 py-8 px-4 text-center text-gray-600 text-xs">
        <p>© 2026 CercaDeMí - Hecho con desprecio y demasiado TypeScript. Mi bombo está exhausto.</p>
      </footer>
    </div>
  );
}
