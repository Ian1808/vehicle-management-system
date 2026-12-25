"use client"

import { useState } from 'react'
import Icon from '@/components/ui/Icon'

export type VehicleEditPayload = {
    plate_number: string
    chassis_number: string
    make_model_year: string
    insurance_panel: string
    /** Present only when it was changed. */
    bank_name?: string
    intake_cost: number
    market_value: number
    repair_cost: number
}

type VehicleEditModalProps = {
    vehicle: {
        id: string
        plate_number: string
        chassis_number: string
        make_model_year: string
        insurance_panel: string
        bank_name?: string | null
        intake_cost: number
        market_value: number
        repair_cost: number
    } | null
    isDark: boolean
    onClose: () => void
    onSave: (payload: VehicleEditPayload) => Promise<boolean>
}

export default function VehicleEditModal({ vehicle, isDark, onClose, onSave }: VehicleEditModalProps) {
    // Initialized from props; the parent mounts this modal with a fresh key per
    // vehicle (key={vehicle.id}), so state is always in sync with the vehicle.
    const [plate, setPlate] = useState(vehicle?.plate_number || '')
    const [chassis, setChassis] = useState(vehicle?.chassis_number || '')
    const [makeModelYear, setMakeModelYear] = useState(vehicle?.make_model_year || '')
    const [insurancePanel, setInsurancePanel] = useState(vehicle?.insurance_panel || '')
    const [bankName, setBankName] = useState(vehicle?.bank_name || '')
    const [intakeCost, setIntakeCost] = useState(vehicle?.intake_cost ? String(vehicle.intake_cost) : '')
    const [marketValue, setMarketValue] = useState(vehicle?.market_value ? String(vehicle.market_value) : '')
    const [repairCost, setRepairCost] = useState(vehicle?.repair_cost ? String(vehicle.repair_cost) : '')
    const [saving, setSaving] = useState(false)

    if (!vehicle) return null

    const bgClass = isDark ? 'bg-zinc-900 border-zinc-800 text-zinc-100' : 'bg-white border-zinc-200 text-zinc-900'
    const inputBgClass = isDark ? 'bg-zinc-950 border-zinc-800 text-white' : 'bg-zinc-50 border-zinc-300 text-zinc-900'
    const labelClass = isDark ? 'text-zinc-400' : 'text-zinc-600'

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault()
        if (!plate.trim() || !chassis.trim() || !makeModelYear.trim()) return
        setSaving(true)
        const ok = await onSave({
            plate_number: plate.trim().toUpperCase(),
            chassis_number: chassis.trim().toUpperCase(),
            make_model_year: makeModelYear.trim(),
            insurance_panel: insurancePanel.trim(),
            ...(bankName.trim() !== (vehicle?.bank_name || '') ? { bank_name: bankName.trim() } : {}),
            intake_cost: intakeCost ? parseFloat(intakeCost) : 0,
            market_value: marketValue ? parseFloat(marketValue) : 0,
            repair_cost: repairCost ? parseFloat(repairCost) : 0,
        })
        setSaving(false)
        if (ok) onClose()
    }

    return (
        <div className="fixed inset-0 bg-zinc-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <div className={`border rounded-xl shadow-xl max-w-lg w-full p-8 max-h-[90vh] overflow-y-auto ${bgClass}`}>
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-xl font-semibold">Edit Vehicle — {vehicle.plate_number}</h3>
                    <button type="button" onClick={onClose} className={`rounded-full w-8 h-8 flex items-center justify-center font-semibold text-lg cursor-pointer ${isDark ? 'bg-zinc-800 text-zinc-400 hover:text-white' : 'bg-zinc-100 text-zinc-600 hover:text-zinc-900'}`}>&times;</button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className={`block text-xs font-semibold mb-1.5 ${labelClass}`}>Plate Number *</label>
                            <input type="text" required value={plate} onChange={(e) => setPlate(e.target.value)} className={`w-full border rounded-lg p-3 text-[13px] font-medium ${inputBgClass}`} />
                        </div>
                        <div>
                            <label className={`block text-xs font-semibold mb-1.5 ${labelClass}`}>Chassis Number (VIN) *</label>
                            <input type="text" required value={chassis} onChange={(e) => setChassis(e.target.value.toUpperCase())} className={`w-full border rounded-lg p-3 text-[13px] font-medium ${inputBgClass}`} />
                        </div>
                    </div>

                    <div>
                        <label className={`block text-xs font-semibold mb-1.5 ${labelClass}`}>Make / Model / Year *</label>
                        <input type="text" required value={makeModelYear} onChange={(e) => setMakeModelYear(e.target.value)} className={`w-full border rounded-lg p-3 text-[13px] font-medium ${inputBgClass}`} />
                    </div>

                    <div>
                        <label className={`block text-xs font-semibold mb-1.5 ${labelClass}`}>Insurance Panel</label>
                        <input type="text" placeholder="e.g. Allianz General" value={insurancePanel} onChange={(e) => setInsurancePanel(e.target.value)} className={`w-full border rounded-lg p-3 text-[13px] font-medium ${inputBgClass}`} />
                    </div>

                    <div>
                        <label className={`block text-xs font-semibold mb-1.5 ${labelClass}`}>Bank</label>
                        <input type="text" placeholder="e.g. Maybank" value={bankName} onChange={(e) => setBankName(e.target.value)} className={`w-full border rounded-lg p-3 text-[13px] font-medium ${inputBgClass}`} />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                            <label className={`block text-xs font-semibold mb-1.5 ${labelClass}`}>Intake Cost (RM)</label>
                            <input type="number" step="0.01" placeholder="0.00" value={intakeCost} onChange={(e) => setIntakeCost(e.target.value)} className={`w-full border rounded-lg p-3 text-[13px] font-medium ${inputBgClass}`} />
                        </div>
                        <div>
                            <label className={`block text-xs font-semibold mb-1.5 ${labelClass}`}>Market Value (RM)</label>
                            <input type="number" step="0.01" placeholder="0.00" value={marketValue} onChange={(e) => setMarketValue(e.target.value)} className={`w-full border rounded-lg p-3 text-[13px] font-medium ${inputBgClass}`} />
                        </div>
                        <div>
                            <label className={`block text-xs font-semibold mb-1.5 ${labelClass}`}>Repair Cost (RM)</label>
                            <input type="number" step="0.01" placeholder="0.00" value={repairCost} onChange={(e) => setRepairCost(e.target.value)} className={`w-full border rounded-lg p-3 text-[13px] font-medium ${inputBgClass}`} />
                        </div>
                    </div>

                    <div className={`flex justify-end gap-3 pt-4 border-t ${isDark ? 'border-zinc-800' : 'border-zinc-200'}`}>
                        <button type="button" onClick={onClose} className={`px-5 py-2.5 rounded-lg text-[13px] font-semibold cursor-pointer ${isDark ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300' : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-700'}`}>Cancel</button>
                        <button type="submit" disabled={saving} className="px-6 py-2.5 rounded-lg text-[13px] font-semibold bg-brand-600 hover:bg-brand-500 text-white cursor-pointer disabled:opacity-50">
                            {saving ? 'Saving…' : 'Save Changes'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    )
}
