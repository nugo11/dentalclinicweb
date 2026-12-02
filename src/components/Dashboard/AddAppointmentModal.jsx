import React, { useState, useEffect } from "react";
import { db, auth } from "../../firebase";
import {
  collection,
  query,
  where,
  getDocs,
  addDoc,
  serverTimestamp,
  doc,
  getDoc,
  updateDoc,
  increment,
} from "firebase/firestore";
import {
  X,
  Search,
  Clock,
  Loader2,
  Check,
  UserPlus,
  PlusCircle,
  Building2,
  CalendarDays,
  AlertCircle,
  Phone,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { transliterateToGeorgian, transliterateToLatin } from "../../utils/transliterateKa";
import FormInput from "../Common/FormInput";
import useLockBodyScroll from "../../hooks/useLockBodyScroll";
import {
  formatPhone,
  cleanPhone,
  validatePhone,
  validateForeignPhone,
  cleanForeignPhone,
  sanitizeForeignPhoneInput,
} from "../../utils/phoneFormatter";
import { scrollToFirstError } from "../../utils/scrollHelper";
import { normalizePlanId, canAddPatient } from "../../config/plans";
import { logActivity } from "../../utils/activityLogger";

const AddAppointmentModal = ({ isOpen, onClose, selectedDate }) => {
  useLockBodyScroll(isOpen);
  const { userData, activeStaff, role, clinicData } = useAuth();
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [isExternal, setIsExternal] = useState(false);
  const [doctors, setDoctors] = useState([]);
  const [formErrors, setFormErrors] = useState({});
  const [toast, setToast] = useState({ show: false, message: "" });
  const isDoctor = role === "doctor";
  const canSelectDoctor = role === "admin" || role === "receptionist" || role === "manager";
  const isReceptionist = role === "receptionist";

  const [formData, setFormData] = useState({
    date: "",
    startTime: "10:00",
    duration: "60",
    service: "",
    doctorId: "",
    doctorName: "",
    externalClinicName: "",
    externalPatientName: "",
  });
  const [quickAddPhone, setQuickAddPhone] = useState("");
  const [quickAddForeign, setQuickAddForeign] = useState(false);
  const [isQuickAdding, setIsQuickAdding] = useState(false);

  // ექიმების ჩამოტვირთვა
  useEffect(() => {
    const fetchDoctors = async () => {
      if (!userData?.clinicId) return;
      const q = query(
        collection(db, "users"),
        where("clinicId", "==", userData.clinicId),
        where("role", "==", "doctor")
      );
      const snapshot = await getDocs(q);
      const docsList = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      setDoctors(docsList);
      
      // თუ ადმინი/რეგისტრატორია და მხოლოდ ერთი ექიმია, ავტომატურად ავირჩიოთ
      if (docsList.length === 1 && canSelectDoctor) {
        setFormData(prev => ({ ...prev, doctorId: docsList[0].id, doctorName: docsList[0].fullName }));
      }
    };
    if (isOpen) fetchDoctors();
  }, [userData?.clinicId, canSelectDoctor, isOpen]);

  useEffect(() => {
    if (isOpen) {
      if (isDoctor) {
        setIsExternal(true);
      } else {
        setIsExternal(false);
      }
      const dateObj = selectedDate ? new Date(selectedDate) : new Date();
      const year = dateObj.getFullYear();
      const month = String(dateObj.getMonth() + 1).padStart(2, "0");
      const day = String(dateObj.getDate()).padStart(2, "0");
      const hours = String(dateObj.getHours()).padStart(2, "0");
      const mins = String(dateObj.getMinutes()).padStart(2, "0");

      setFormData((prev) => ({
        ...prev,
        date: `${year}-${month}-${day}`,
        startTime: `${hours}:${mins}`,
      }));
    }
  }, [isOpen, selectedDate, isDoctor]);

  useEffect(() => {
    const searchPatients = async () => {
      if (searchTerm.length < 2 || isExternal) {
        setSearchResults([]);
        return;
      }
      const clinicId = userData?.clinicId;
      if (!clinicId) return;

      const q = query(
        collection(db, "patients"),
        where("clinicId", "==", clinicId),
      );
      const snapshot = await getDocs(q);
      const filtered = snapshot.docs
        .map((doc) => ({ id: doc.id, ...doc.data() }))
        .filter((p) =>
          p.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
          (p.personalId && p.personalId.includes(searchTerm))
        );
      setSearchResults(filtered);
    };
    searchPatients();
  }, [searchTerm, isExternal, userData?.clinicId]);

  const handleQuickAdd = async () => {
    if (!searchTerm) return;
    
    // ტელეფონის ვალიდაცია (უცხო ქვეყნის მოქალაქეზე შეზღუდვა მოხსნილია)
    const phoneError = quickAddForeign
      ? validateForeignPhone(quickAddPhone, true)
      : validatePhone(quickAddPhone, true);
    if (phoneError) {
      setFormErrors({ ...formErrors, quickAddPhone: phoneError });
      setToast({ show: true, message: phoneError });
      setTimeout(() => setToast({ show: false, message: "" }), 3000);
      return;
    }

    const cleaned = quickAddForeign
      ? cleanForeignPhone(quickAddPhone)
      : cleanPhone(quickAddPhone);

    setLoading(true);
    try {
      const clinicId = userData?.clinicId;
      const existingSnap = await getDocs(
        query(collection(db, "patients"), where("clinicId", "==", clinicId))
      );
      if (!canAddPatient(clinicData?.plan, existingSnap.size)) {
        const limitErr = "პაციენტების ლიმიტი ამოწურულია. გთხოვთ განაახლოთ ტარიფი.";
        setFormErrors({ ...formErrors, quickAddPhone: limitErr });
        setToast({ show: true, message: limitErr });
        setTimeout(() => setToast({ show: false, message: "" }), 3500);
        setLoading(false);
        return;
      }

      const docRef = await addDoc(collection(db, "patients"), {
        fullName: searchTerm,
        phone: cleaned,
        isForeignCitizen: Boolean(quickAddForeign),
        clinicId,
        createdAt: serverTimestamp(),
        status: "active",
      });
      await logActivity(
        clinicId,
        activeStaff || userData || { uid: auth.currentUser?.uid, fullName: "Unknown", role: "unknown" },
        "patient_create",
        `დაემატა ახალი პაციენტი (სწრაფი დამატება): ${searchTerm}`,
        { patientId: docRef.id, fullName: searchTerm }
      );
      setSelectedPatient({ id: docRef.id, fullName: searchTerm, phone: cleaned, isForeignCitizen: Boolean(quickAddForeign) });
      setSearchTerm(searchTerm);
      setSearchResults([]);
      setIsQuickAdding(false);
      setQuickAddPhone("");
      setQuickAddForeign(false);
    } catch (e) {
      console.error(e);
    }
    setLoading(false);
  };

  const sendAppointmentSms = async (patientPhone, date, time, service, doctorName) => {
    if (!patientPhone || patientPhone === "არ არის მითითებული") return;

    // კლინიკის პაკეტის დადგენა (Free პაკეტზე SMS არ იგზავნება, ყველა დანარჩენზე - Custom, Business და ა.შ. იგზავნება)
    let clinicInfo = clinicData;
    const clinicId = userData?.clinicId || activeStaff?.clinicId;
    if ((!clinicInfo || !clinicInfo.plan) && clinicId) {
      try {
        const cSnap = await getDoc(doc(db, "clinics", clinicId));
        if (cSnap.exists()) {
          clinicInfo = { id: cSnap.id, ...cSnap.data() };
        }
      } catch (err) {
        console.warn("Could not check clinic plan for SMS:", err);
      }
    }

    const rawPlan = (clinicInfo?.plan || "free").toString().toLowerCase().trim();
    const currentPlan = normalizePlanId(rawPlan);

    if (currentPlan === "free") {
      console.log("SMS შეტყობინება გაუქმებულია: Free პაკეტს არ გააჩნია SMS ფუნქციონალი.");
      return;
    }

    // ნომრის გაწმენდა და ფორმატირება (995...)
    const cleaned = cleanPhone(patientPhone);
    let formattedPhone = "";
    if (cleaned.startsWith("5") && cleaned.length === 9) {
      formattedPhone = "995" + cleaned;
    } else {
      const digits = String(patientPhone).replace(/\D/g, "");
      if (digits.length === 9 && digits.startsWith("5")) {
        formattedPhone = "995" + digits;
      } else if (digits.length === 12 && digits.startsWith("995")) {
        formattedPhone = digits;
      }
    }

    if (!formattedPhone || formattedPhone.length !== 12) {
      console.warn("SMS canceled: invalid phone number length", patientPhone, formattedPhone);
      return;
    }

    // ტრანსლიტერაცია და მონაცემების მომზადება
    const clinicLatin = transliterateToLatin(clinicInfo?.clinicName || "Clinic");
    const serviceLatin = transliterateToLatin(service || "Konsultacia");
    const doctorLatin = transliterateToLatin(doctorName || "Doctor");
    const clinicPhone = clinicInfo?.phone || "";

    let message = `javshani ${clinicLatin}\nProcedura: ${serviceLatin}\nTarigi ${date} - ${time}\n${doctorLatin}`;
    if (clinicPhone) {
      message += `\ncvlilebis shemtxvevashi, dagvireket ${clinicPhone}`;
    }

    try {
      const idToken = await auth.currentUser?.getIdToken?.();
      if (!idToken) return;
      const resp = await fetch(`/api/send-appointment-sms`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          phone: formattedPhone,
          text: message,
        }),
      });
      const data = await resp.json().catch(() => null);
      console.log("Appointment SMS Sent successfully:", data);
      return data;
    } catch (err) {
      console.error("SMS Notification Error:", err);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // ექიმს არ შეუძლია ჩემ კლინიკაში ჯავშნის დამატება (მხოლოდ სხვა კლინიკაში)
    if (isDoctor && !isExternal) {
      setToast({ show: true, message: "ექიმს არ აქვს საკუთარ კლინიკაში ჯავშნის დამატების უფლება." });
      setTimeout(() => setToast({ show: false, message: "" }), 3500);
      return;
    }

    // შევამოწმოთ თუ ადმინია წარსულში ჯავშნისას
    const now = new Date();
    const [year, month, day] = formData.date.split("-");
    const [hours, minutes] = formData.startTime.split(":");
    const selected = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
    selected.setHours(parseInt(hours), parseInt(minutes), 0, 0);
    
    // შეზღუდვა: წარსულში ჯავშნის უფლება მხოლოდ ადმინს/მენეჯერს აქვს და მხოლოდ სხვა კლინიკებისთვის.
    // თუ კლინიკის შიდა ჯავშანია, წარსულში ჩამატება ყველასთვის აკრძალულია.
    if (selected < now && !isExternal) {
        setToast({ show: true, message: "შიდა ჯავშნის გაკეთება წარსულში აკრძალულია" });
        setTimeout(() => setToast({ show: false, message: "" }), 3000);
        return;
    }
    
    // ვალიდაცია
    const errors = {};
    if (!isExternal && !selectedPatient) errors.patient = true;
    if (isExternal && !formData.externalPatientName) errors.externalPatientName = true;
    if (isExternal && !formData.externalClinicName) errors.externalClinicName = true;
    if (!formData.date) errors.date = true;
    if (!formData.startTime) errors.startTime = true;
    if (!formData.service) errors.service = true;
    if (canSelectDoctor && !isExternal && !formData.doctorId) errors.doctorId = true;

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      setToast({ show: true, message: "გთხოვთ შეავსოთ ყველა აუცილებელი ველი (*)" });
      scrollToFirstError('.app-sheet');
      setTimeout(() => {
        setToast({ show: false, message: "" });
      }, 4000);
      return;
    }

    setLoading(true);
    try {
      const clinicId = userData?.clinicId;

      const [year, month, day] = formData.date.split("-");
      const [hours, minutes] = formData.startTime.split(":");

      const startDateTime = new Date();
      startDateTime.setFullYear(parseInt(year), parseInt(month) - 1, parseInt(day));
      startDateTime.setHours(parseInt(hours), parseInt(minutes), 0, 0);

      const endDateTime = new Date(startDateTime.getTime() + parseInt(formData.duration) * 60000);

      const targetDoctorId = canSelectDoctor ? formData.doctorId : (activeStaff?.id || userData?.uid);
      const targetDoctorName = canSelectDoctor ? formData.doctorName : (activeStaff?.fullName || userData?.fullName);

      // Overlap check for doctor within clinic
      if (targetDoctorId && clinicId) {
        const qOverlap = query(
          collection(db, "appointments"),
          where("clinicId", "==", clinicId),
          where("doctorId", "==", targetDoctorId)
        );
        const overlapSnapshot = await getDocs(qOverlap);
        const hasOverlap = overlapSnapshot.docs.some((docSnap) => {
          const app = docSnap.data();
          if (app.status === "cancelled") return false;
          const existStart = new Date(app.start).getTime();
          const existEnd = new Date(app.end).getTime();
          const newStart = startDateTime.getTime();
          const newEnd = endDateTime.getTime();
          return newStart < existEnd && newEnd > existStart;
        });

        if (hasOverlap) {
          setToast({ show: true, message: "არჩეულ დროს ექიმს უკვე აქვს სხვა ჩანაწერი!" });
          setTimeout(() => setToast({ show: false, message: "" }), 4000);
          setLoading(false);
          return;
        }
      }

      let displayTitle = isExternal
        ? `${formData.externalPatientName} (${formData.externalClinicName})`
        : selectedPatient?.fullName;

      // პაციენტის ტელეფონის წამოღება SMS-ისთვის და ჯავშანში ჩასაწერად
      let phoneToSend = selectedPatient?.phone || "";
      if (!phoneToSend && selectedPatient?.id && !isExternal) {
        try {
          const patSnap = await getDoc(doc(db, "patients", selectedPatient.id));
          if (patSnap.exists()) {
            phoneToSend = patSnap.data().phone || "";
          }
        } catch (patErr) {
          console.warn("Could not fetch patient phone for appointment:", patErr);
        }
      }

      await addDoc(collection(db, "appointments"), {
        clinicId,
        patientId: isExternal ? "external" : selectedPatient?.id,
        patientName: displayTitle,
        patientPhone: phoneToSend || "",
        doctorId: targetDoctorId,
        doctorName: targetDoctorName,
        start: startDateTime.toISOString(),
        end: endDateTime.toISOString(),
        service: formData.service,
        isExternal,
        externalClinic: isExternal ? formData.externalClinicName : null,
        status: "scheduled",
        color: isExternal ? "#94A3B8" : "#7C3AED",
        createdAt: serverTimestamp(),
      });

      // პაციენტის ვიზიტების მთვლელის გაზრდა
      if (!isExternal && selectedPatient?.id) {
        try {
          await updateDoc(doc(db, "patients", selectedPatient.id), {
            appointmentCount: increment(1)
          });
        } catch (patErr) {
          console.warn("Could not increment appointmentCount:", patErr);
        }
      }

      // SMS გაგზავნა ჯავშნისას (მხოლოდ ფასიან პაკეტებზე: Custom, Business და ა.შ. Free-ზე არ იგზავნება)
      if (!isExternal && phoneToSend) {
        const docName = canSelectDoctor ? formData.doctorName : (activeStaff?.fullName || userData?.fullName);
        await sendAppointmentSms(phoneToSend, formData.date, formData.startTime, formData.service, docName);
      }

      onClose();
      setSearchTerm("");
      setSelectedPatient(null);
      setFormData({
        date: "",
        startTime: "10:00",
        duration: "60",
        service: "",
        doctorId: "",
        doctorName: "",
        externalClinicName: "",
        externalPatientName: "",
      });
    } catch (error) {
      console.error("Error adding appointment:", error);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const inputClasses =
    "w-full px-5 py-4 bg-surface-soft rounded-2xl outline-none font-bold text-sm text-text-main focus:bg-surface border-2 border-transparent focus:border-brand-purple transition-all autofill-fix";

  const showDropdown = searchTerm.length >= 2 && searchTerm !== selectedPatient?.fullName;

  return (
    <div className="fixed inset-0 z-[110] flex items-end md:items-center justify-center p-0 md:p-4">

      <div className="app-overlay fixed inset-0 touch-none" onClick={onClose} onTouchMove={(e) => e.preventDefault()} />

      {/* Toast Notification */}
      {toast.show && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[200] animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="bg-red-500/10 border border-red-500/20 text-red-600 px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-3 backdrop-blur-md">
            <AlertCircle size={18} className="text-red-500" />
            <span className="text-[11px] font-black uppercase tracking-widest">{toast.message}</span>
          </div>
        </div>
      )}

      <div className="app-sheet bg-surface rounded-t-[32px] md:rounded-[40px] w-full max-w-lg shadow-2xl relative z-10 overflow-visible font-nino animate-in slide-in-from-bottom-4 md:zoom-in-95 duration-200">
        <div className="w-12 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto my-2.5 md:hidden" />
        <div className="p-5 md:p-8 border-b border-border-main flex justify-between items-center bg-surface-soft/50 rounded-t-[32px] md:rounded-t-[40px]">
          <div className="flex items-center gap-4">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-lg ${isExternal ? "bg-slate-500 text-white shadow-slate-500/20" : "bg-brand-purple text-white shadow-brand-purple/20"}`}>
              {isExternal ? <Building2 size={24} /> : <CalendarDays size={24} />}
            </div>
            <div>
              <h2 className="text-xl font-black text-text-main italic tracking-tight">ვიზიტის ჩანიშვნა</h2>
              <p className="text-[10px] text-text-muted font-bold uppercase tracking-widest mt-0.5">
                {isExternal ? "პირადი განრიგი" : "კლინიკის ბაზა"}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-2.5 text-text-muted hover:text-sale-red hover:bg-red-500/10 rounded-xl transition-colors">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 md:p-8 space-y-6 overflow-y-auto max-h-[80vh] md:max-h-[70vh] overscroll-contain custom-scrollbar">
          {/* რეჟიმის არჩევა: ექიმს შეუძლია მხოლოდ სხვა კლინიკაში ჯავშნის მონიშვნა */}
          {isDoctor ? (
            <div className="p-3 bg-slate-500/10 border border-slate-500/20 rounded-2xl flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-700 dark:text-slate-300">
                სხვა კლინიკაში ჯავშნის მონიშვნა
              </span>
              <span className="text-[9px] font-black uppercase px-2.5 py-1 bg-slate-500 text-white rounded-lg">
                პირადი განრიგი
              </span>
            </div>
          ) : !isReceptionist ? (
            <div className="flex p-1 bg-surface-soft rounded-2xl">
              <button 
                type="button" 
                onClick={() => { setIsExternal(false); setSelectedPatient(null); setSearchTerm(""); }} 
                className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${!isExternal ? "bg-surface text-brand-purple shadow-sm" : "text-text-muted hover:text-gray-600"}`}
              >
                ჩემი კლინიკა
              </button>
              <button 
                type="button" 
                onClick={() => setIsExternal(true)} 
                className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${isExternal ? "bg-slate-500 text-white shadow-sm" : "text-text-muted hover:text-gray-600"}`}
              >
                სხვა კლინიკა
              </button>
            </div>
          ) : null}

          {!isExternal ? (
            <div className="space-y-3 relative z-50">
              <FormInput 
                label="პაციენტის ძებნა" 
                icon={Search} 
                placeholder="ჩაწერეთ სახელი (გიორგი)..." 
                value={searchTerm} 
                error={formErrors.patient}
                onChange={(val) => { 
                  setSearchTerm(transliterateToGeorgian(val)); 
                  if (selectedPatient) setSelectedPatient(null); 
                }} 
              />

              {showDropdown && (
                <div className="absolute top-full left-0 right-0 mt-2 bg-surface border border-border-main rounded-2xl max-h-48 overflow-y-auto shadow-2xl p-2 space-y-1 z-50">
                  {searchResults.map((p) => (
                    <div key={p.id} onClick={() => { setSelectedPatient(p); setSearchTerm(p.fullName); }} className="p-3 hover:bg-brand-purple/5 rounded-xl cursor-pointer flex items-center justify-between group transition-all">
                      <div>
                        <span className="font-bold text-sm text-text-main block">{p.fullName}</span>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-[9px] font-black uppercase tracking-widest text-text-muted bg-surface-soft px-2 py-0.5 rounded-md">ID: {p.personalId || "არ აქვს"}</span>
                          <span className="text-[9px] font-black uppercase tracking-widest text-text-muted">ტელ: {p.phone || "-"}</span>
                        </div>
                      </div>
                      <PlusCircle size={16} className="opacity-0 group-hover:opacity-100 text-brand-purple" />
                    </div>
                  ))}
                  {searchResults.length === 0 && !isQuickAdding && (
                    <button type="button" onClick={() => setIsQuickAdding(true)} className="w-full p-4 flex items-center gap-3 text-brand-purple bg-brand-purple/5 rounded-xl hover:bg-brand-purple/10 transition-all group">
                      <PlusCircle size={18} />
                      <span className="text-[11px] font-black uppercase tracking-widest">დაამატე: "{searchTerm}"</span>
                    </button>
                  )}
                  {isQuickAdding && (
                    <div className="p-4 space-y-3 bg-surface-soft/50 rounded-xl animate-in fade-in zoom-in-95 duration-200">
                       <div className="flex items-center justify-between ml-2">
                         <p className="text-[9px] font-black uppercase tracking-widest text-text-muted">შეიყვანეთ ტელეფონი</p>
                         {quickAddForeign ? (
                           <span className="text-[9px] font-bold text-text-muted">საერთაშორისო</span>
                         ) : quickAddPhone ? (
                           <span className="text-[9px] font-bold text-text-muted">
                             {cleanPhone(quickAddPhone).startsWith("5") 
                               ? `მობილური (${cleanPhone(quickAddPhone).length}/9)` 
                               : `ქალაქის (${cleanPhone(quickAddPhone).length}/10)`}
                           </span>
                         ) : null}
                       </div>
                       <label className="flex items-center gap-2 ml-2 cursor-pointer select-none">
                         <input
                           type="checkbox"
                           checked={quickAddForeign}
                           onChange={(e) => {
                             const checked = e.target.checked;
                             setQuickAddForeign(checked);
                             if (!checked) {
                               setQuickAddPhone((prev) => formatPhone(prev));
                             }
                             if (formErrors.quickAddPhone) {
                               setFormErrors((prev) => ({ ...prev, quickAddPhone: undefined }));
                             }
                           }}
                           className="w-3.5 h-3.5 rounded accent-brand-purple cursor-pointer"
                         />
                         <span className="text-[10px] font-black text-text-muted">
                           უცხო ქვეყნის მოქალაქე (ტელეფონის შეზღუდვის მოხსნა)
                         </span>
                       </label>
                       <div className="flex gap-2">
                          <div className="relative flex-1">
                            <Phone size={16} className={`absolute left-4 top-1/2 -translate-y-1/2 ${formErrors.quickAddPhone ? "text-red-500" : "text-text-muted"}`} />
                            <input 
                              type="tel" 
                              maxLength={quickAddForeign ? undefined : 15}
                              placeholder={quickAddForeign ? "მაგ: +44 7700 900077" : "5XX XX XX XX ან 032 2 11 00 11"}
                              value={quickAddPhone}
                              onChange={(e) => {
                                const nextVal = quickAddForeign
                                  ? sanitizeForeignPhoneInput(e.target.value)
                                  : formatPhone(e.target.value);
                                setQuickAddPhone(nextVal);
                                if (formErrors.quickAddPhone) {
                                  setFormErrors({ ...formErrors, quickAddPhone: undefined });
                                }
                              }}
                              className={`w-full pl-10 pr-4 py-3 bg-surface border-2 rounded-xl outline-none font-bold text-sm transition-all ${formErrors.quickAddPhone ? "border-red-500 bg-red-500/10" : "border-border-main focus:border-brand-purple"}`}
                            />
                          </div>
                          <button 
                            type="button" 
                            onClick={handleQuickAdd}
                            disabled={loading}
                            className="px-6 bg-brand-purple text-white rounded-xl font-black text-[10px] uppercase tracking-widest shadow-lg shadow-brand-purple/20 hover:brightness-110 cursor-pointer"
                          >
                            {loading ? <Loader2 className="animate-spin" size={16} /> : "შენახვა"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsQuickAdding(false);
                              setQuickAddForeign(false);
                            }}
                            className="p-3 text-text-muted hover:bg-red-500/10 hover:text-red-500 rounded-xl transition-all cursor-pointer"
                          >
                             <X size={16} />
                          </button>
                       </div>
                       {formErrors.quickAddPhone && (
                         <p className="text-[9px] font-black text-red-500 uppercase tracking-widest ml-2">{formErrors.quickAddPhone}</p>
                       )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <FormInput 
                label="პაციენტი" 
                required 
                placeholder="პაციენტის სახელი" 
                value={formData.externalPatientName} 
                error={formErrors.externalPatientName}
                onChange={val => setFormData({ ...formData, externalPatientName: transliterateToGeorgian(val) })} 
              />
              <FormInput 
                label="კლინიკა" 
                required 
                placeholder="კლინიკის სახელი" 
                value={formData.externalClinicName} 
                error={formErrors.externalClinicName}
                onChange={val => setFormData({ ...formData, externalClinicName: transliterateToGeorgian(val) })} 
              />
            </div>
          )}

          {/* ექიმის არჩევა (ადმინისთვის და რეგისტრატორისთვის) */}
          {canSelectDoctor && !isExternal && (
            <div className="space-y-2">
              <label className="text-[10px] font-black text-text-muted uppercase tracking-widest ml-2 italic">
                აირჩიეთ ექიმი <span className="text-red-500">*</span>
              </label>
              <select
                required
                value={formData.doctorId}
                onChange={(e) => {
                  const doc = doctors.find(d => d.id === e.target.value);
                  setFormData({ ...formData, doctorId: e.target.value, doctorName: doc?.fullName || "" });
                  if (formErrors.doctorId) setFormErrors({ ...formErrors, doctorId: false });
                }}
                className={`${inputClasses} appearance-none cursor-pointer ${formErrors.doctorId ? "border-red-500 bg-red-50" : ""}`}
              >
                <option value="">აირჩიეთ ექიმი</option>
                {doctors.map(doc => (
                  <option key={doc.id} value={doc.id}>{doc.fullName}</option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <FormInput 
              type="date" 
              label="თარიღი" 
              required 
              value={formData.date} 
              error={formErrors.date}
              onChange={val => setFormData({ ...formData, date: val })} 
            />
            <FormInput 
              type="time" 
              label="დრო" 
              required 
              value={formData.startTime} 
              error={formErrors.startTime}
              onChange={val => setFormData({ ...formData, startTime: val })} 
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2 relative">
              <label className="text-[10px] font-black text-text-muted uppercase tracking-widest ml-2 italic">ხანგრძლივობა</label>
              <select value={formData.duration} onChange={(e) => setFormData({ ...formData, duration: e.target.value })} className={`${inputClasses} appearance-none cursor-pointer`}>
                <option value="30">30 წუთი</option>
                <option value="60">1 საათი</option>
                <option value="90">1.5 საათი</option>
                <option value="120">2 საათი</option>
                <option value="180">3 საათი</option>
                <option value="240">4 საათი</option>
                <option value="300">5 საათი</option>
                <option value="360">6 საათი</option>
                <option value="480">სრული დღე</option>
              </select>
            </div>
            <FormInput 
              label="მომსახურება" 
              required 
              placeholder={isExternal ? "მაგ: კონსულტაცია" : "მაგ: იმპლანტაცია"} 
              value={formData.service} 
              error={formErrors.service}
              onChange={val => setFormData({ ...formData, service: transliterateToGeorgian(val) })} 
            />
          </div>

          <button type="submit" disabled={loading} className={`w-full py-5 text-white rounded-[20px] font-black text-[11px] uppercase tracking-widest shadow-xl transition-all flex justify-center items-center gap-3 active:scale-[0.98] ${isExternal ? "bg-slate-500 hover:bg-slate-600 shadow-slate-500/20" : "bg-brand-purple hover:brightness-110 shadow-brand-purple/20"}`}>
            {loading ? <Loader2 className="animate-spin" size={20} /> : "ჯავშნის დადასტურება"}
          </button>
        </form>
      </div>
    </div>
  );
};

export default AddAppointmentModal;
